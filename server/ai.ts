import { env } from './env.js';

// Gemini qua REST (gói miễn phí của Google AI Studio). KHÔNG gửi họ tên HS cho AI:
// bot luôn gọi "em", tên chỉ hiện ở giao diện. Lưu ý: gói miễn phí, Google được dùng dữ liệu để cải tiến sản phẩm.
type Turn = { role: 'user' | 'model'; text: string };

async function gemini(system: string, turns: Turn[], opts: { json?: boolean; maxTokens?: number; temperature?: number } = {}) {
  if (!env.geminiKey) return null;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent`;
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
        generationConfig: {
          temperature: opts.temperature ?? 0.6,
          maxOutputTokens: opts.maxTokens ?? 400,
          ...(opts.json ? { responseMimeType: 'application/json' } : {}),
        },
        safetySettings: [
          'HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH', 'HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_DANGEROUS_CONTENT',
        ].map((category) => ({ category, threshold: 'BLOCK_LOW_AND_ABOVE' })),
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) { console.warn('Gemini lỗi', r.status, (await r.text()).slice(0, 200)); return null; }
    const j: any = await r.json();
    const text = (j.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('').trim();
    return text || null;
  } catch (e) {
    console.warn('Gemini không phản hồi', e);
    return null;
  }
}

function parseJson<T>(s: string | null): T | null {
  if (!s) return null;
  try { return JSON.parse(s.replace(/^```(json)?/i, '').replace(/```$/, '').trim()); } catch { return null; }
}

const PERSONA: Record<string, string> = {
  friendly: 'thân thiện, vui vẻ, hay khen ngợi',
  coach: 'như huấn luyện viên: ngắn gọn, khích lệ, thử thách nhẹ',
  explorer: 'như nhà thám hiểm: tò mò, đặt câu hỏi gợi mở',
  calm: 'nhẹ nhàng, kiên nhẫn, nói chậm rãi',
};

export interface BotContext {
  sessionTitle: string; subject?: string | null; grade: number;
  stationName: string; stationDesc?: string | null; knowledge?: string | null;
  persona?: string | null; customPrompt?: string | null; blocked?: string | null; maxHints: number;
  tasks: { title: string; type: string; summary: string; hints: string[] }[];
}

export function botSystemPrompt(c: BotContext) {
  return `Bạn là trợ giảng AI tại góc "${c.stationName}" trong phiên học "${c.sessionTitle}"${c.subject ? ` (môn ${c.subject})` : ''}, dành cho học sinh lớp ${c.grade} ở Việt Nam.
Xưng "mình", gọi học sinh là "em". Câu ngắn (tối đa 3 câu), từ ngữ dễ hiểu với trẻ ${c.grade + 5} tuổi, có thể dùng 1 biểu tượng cảm xúc.
Tính cách: ${PERSONA[c.persona || 'friendly'] || c.persona}.
Vai trò: hướng dẫn nhiệm vụ của góc, giải đáp CHỈ trong phạm vi bài học. KHÔNG đưa đáp án trực tiếp — gợi ý dần dần (tối đa ${c.maxHints} lần cho mỗi câu), rồi khích lệ em tự làm.
Nếu em hỏi ngoài bài: "Mình chỉ hỗ trợ bài hôm nay thôi nhé! 😊". Nếu em buồn, bị bắt nạt hay gặp chuyện không an toàn: khuyên em nói ngay với thầy/cô hoặc bấm nút "Nhắn thầy/cô".
Không hỏi, không nhắc họ tên, địa chỉ, số điện thoại hay thông tin riêng của em.
${c.stationDesc ? `Mô tả góc: ${c.stationDesc}\n` : ''}Nhiệm vụ của góc:
${c.tasks.map((t, i) => `${i + 1}. ${t.title} (${t.type}) — ${t.summary}`).join('\n') || '(chưa có)'}
${c.knowledge ? `Kiến thức bài học (chỉ dựa vào đây):\n"""${c.knowledge.slice(0, 6000)}"""` : ''}
${c.customPrompt ? `Hướng dẫn thêm của thầy/cô: ${c.customPrompt}` : ''}
${c.blocked ? `Chủ đề KHÔNG được nói tới: ${c.blocked}` : ''}`;
}

// Khi không có khóa Gemini hoặc Gemini lỗi: bot gợi ý theo nội dung thầy/cô đã nhập
function offlineReply(c: BotContext, message: string, hintNo: number) {
  const m = message.toLowerCase();
  const allHints = c.tasks.flatMap((t) => t.hints).filter(Boolean);
  if (/gợi ý|goi y|khó|kho|không biết|ko biet|giúp|giup|help/.test(m) && allHints.length) {
    const h = allHints[Math.min(hintNo, allHints.length - 1)];
    return `💡 Gợi ý: ${h}`;
  }
  if (/xin chào|chào|chao|hello|hi\b/.test(m)) return `Chào em! Ở góc ${c.stationName}, em hãy làm lần lượt từng nhiệm vụ nhé. Cần gợi ý thì gõ "gợi ý" 😊`;
  if (c.knowledge) {
    const words = new Set(m.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
    const sents = c.knowledge.split(/(?<=[.!?\n])\s+/).filter((s) => s.trim().length > 10);
    let best = '', score = 0;
    for (const s of sents) {
      const sc = s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => words.has(w)).length;
      if (sc > score) { score = sc; best = s; }
    }
    if (score >= 1) return `📖 Em đọc lại ý này nhé: “${best.trim().slice(0, 240)}” — rồi thử tự trả lời xem!`;
  }
  return 'Em đọc lại kĩ nhiệm vụ và phần hướng dẫn của góc nhé. Gõ "gợi ý" nếu em cần mình giúp, hoặc bấm "Nhắn thầy/cô" 🙋';
}

export async function botReply(c: BotContext, history: Turn[], message: string, hintNo: number) {
  const out = await gemini(botSystemPrompt(c), [...history.slice(-10), { role: 'user', text: message.slice(0, 600) }], { maxTokens: 250 });
  return { text: out || offlineReply(c, message, hintNo), ai: !!out };
}

export async function gradeShortAnswer(task: { prompt: string; rubric?: string; sample?: string; points: number; grade: number }, answer: string) {
  const sys = `Bạn là giáo viên tiểu học Việt Nam chấm bài tự luận ngắn lớp ${task.grade}. Chấm công bằng, động viên. Trả về JSON {"score": số từ 0 đến ${task.points}, "feedback": "nhận xét 1–2 câu, gọi học sinh là em, nêu 1 điểm tốt và 1 điều cần sửa"}.`;
  const user = `Đề: ${task.prompt}\n${task.rubric ? `Tiêu chí chấm: ${task.rubric}\n` : ''}${task.sample ? `Bài mẫu/đáp án gợi ý: ${task.sample}\n` : ''}Bài làm của học sinh: """${answer.slice(0, 3000)}"""`;
  const j = parseJson<{ score: number; feedback: string }>(await gemini(sys, [{ role: 'user', text: user }], { json: true, temperature: 0.2, maxTokens: 300 }));
  if (!j || typeof j.score !== 'number') return null;
  return { score: Math.max(0, Math.min(task.points, Math.round(j.score * 2) / 2)), feedback: String(j.feedback || '').slice(0, 500) };
}

export async function generateQuiz(input: { knowledge: string; subject?: string | null; grade: number; count: number }) {
  const sys = `Bạn soạn câu hỏi trắc nghiệm cho học sinh lớp ${input.grade} Việt Nam theo Chương trình GDPT 2018. Câu ngắn, rõ, mỗi câu 3–4 lựa chọn, đúng 1 đáp án, có 1 gợi ý không lộ đáp án. Chỉ dùng kiến thức được cung cấp.
Trả về JSON: {"questions":[{"q":"...","options":["...","..."],"answer":0,"hint":"..."}]}`;
  const user = `${input.subject ? `Môn: ${input.subject}\n` : ''}Số câu: ${input.count}\nKiến thức:\n"""${input.knowledge.slice(0, 8000)}"""`;
  const j = parseJson<{ questions: { q: string; options: string[]; answer: number; hint?: string }[] }>(
    await gemini(sys, [{ role: 'user', text: user }], { json: true, temperature: 0.5, maxTokens: 2000 }));
  if (!j?.questions?.length) return null;
  return j.questions
    .filter((x) => x.q && Array.isArray(x.options) && x.options.length >= 2 && Number.isInteger(x.answer) && x.answer >= 0 && x.answer < x.options.length)
    .slice(0, 15)
    .map((x) => ({ q: x.q, options: x.options.slice(0, 5).map(String), answer: x.answer, hint: x.hint || '', skills: [] as string[] }));
}

export const aiEnabled = () => !!env.geminiKey;
