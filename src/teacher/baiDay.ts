// Tính toán cho phần soạn bài, tách khỏi giao diện để kiểm thử được.
import { DEFAULT_SCORING } from '../ui';

export const LOAI: Record<string, { hinh: string; ten: string; ta: string }> = {
  quiz: { hinh: '❓', ten: 'Trắc nghiệm', ta: 'Máy tự chấm' },
  short_answer: { hinh: '✏️', ten: 'Viết câu trả lời', ta: 'Thầy cô chấm' },
  practice: { hinh: '✋', ten: 'Làm theo các bước', ta: 'Em làm xong bước nào thì đánh dấu' },
  photo: { hinh: '📷', ten: 'Chụp ảnh bài làm', ta: 'Thầy cô chấm' },
};
let dem = 0;
const maTam = () => `tam${++dem}`;
export const cauMoi = () => ({ q: '', options: ['', '', ''], answer: 0, hint: '', skills: [] as string[] });
export const viecMoi = (type: string) => ({
  _k: maTam(), title: '', type, points: 10, scoring_mode: DEFAULT_SCORING[type], skills: [] as string[],
  content: type === 'quiz' ? { questions: [cauMoi()] } : type === 'practice' ? { prompt: '', steps: [''] } : { prompt: '' },
});
export const gocMoi = (name: string, emoji: string) => ({ _k: maTam(), name, emoji, description: '', knowledge_text: '', bot_persona: 'friendly', bot_max_hints: 3, tasks: [] as any[] });
export const baiMoi = () => ({
  title: '', subject: 'Tiếng Việt', grade_level: 5, class_id: null as string | null, device_mode: 'shared', rotation_mode: 'teacher_directed', rotation_minutes: 10, group_count: 4, status: 'draft',
  stations: [gocMoi('Góc Khám phá', '🔍'), gocMoi('Góc Thực hành', '✋'), gocMoi('Góc Sáng tạo', '🎨'), gocMoi('Góc Trải nghiệm', '🌱')],
});
/** Mỗi góc, mỗi việc có một mã riêng trên máy, để biết cái nào là cái nào trước khi máy chủ cấp mã thật. */
export const danhMa = (stations: any[]) => stations.map((s) => ({ ...s, _k: s._k || maTam(), tasks: s.tasks.map((t: any) => ({ ...t, _k: t._k || maTam() })) }));

/** Gắn mã máy chủ vừa cấp vào bản đang soạn. Thầy cô có thể đã sửa tiếp trong lúc chờ lưu, nên dò theo mã trên máy. */
export function ganMa(dangSoan: any[], daGui: any[], traVe: { id: string; tasks: string[] }[]) {
  const ma = new Map<string, string>();
  daGui.forEach((s, i) => { if (!traVe[i]) return; ma.set(s._k, traVe[i].id); s.tasks.forEach((t: any, j: number) => { if (traVe[i].tasks[j]) ma.set(t._k, traVe[i].tasks[j]); }); });
  return dangSoan.map((s) => ({ ...s, id: ma.get(s._k) ?? s.id, tasks: s.tasks.map((t: any) => ({ ...t, id: ma.get(t._k) ?? t.id })) }));
}

const coChu = (x: unknown) => !!String(x ?? '').trim();
const luaChon = (q: any) => (q.options || []).filter(coChu);
/** Câu đủ để học sinh làm. Máy chủ chỉ giữ những câu này. */
export const cauDu = (q: any) => coChu(q.q) && luaChon(q).length >= 2;

export function loiViec(t: any): string[] {
  const c = t.content || {};
  if (t.type === 'quiz') {
    const qs: any[] = c.questions || [];
    if (!qs.length) return ['chưa có câu hỏi'];
    return qs.flatMap((q, i) => (!coChu(q.q) ? [`câu ${i + 1} chưa có nội dung`] : luaChon(q).length < 2 ? [`câu ${i + 1} cần ít nhất 2 lựa chọn`] : !coChu(q.options[q.answer]) ? [`câu ${i + 1} chưa chọn đáp án đúng`] : []));
  }
  if (t.type === 'practice') return (c.steps || []).some(coChu) ? [] : ['chưa có bước nào'];
  return coChu(c.prompt) ? [] : ['chưa có đề bài'];
}
export interface CanXem { buoc: 1 | 2; goc?: number; viec?: number; loi: string; trong?: boolean }
export function xemLai(d: any): CanXem[] {
  const ra: CanXem[] = [];
  if (!coChu(d.title)) ra.push({ buoc: 1, loi: 'Bài chưa có tên.' });
  if (!d.class_id) ra.push({ buoc: 1, loi: 'Chưa chọn lớp. Thầy cô cần chọn trước khi vào lớp dạy.' });
  d.stations.forEach((s: any, goc: number) => {
    const g = s.name || `Góc ${goc + 1}`;
    if (!s.tasks.length) ra.push({ buoc: 2, goc, loi: `${g} chưa có nhiệm vụ.`, trong: true });
    s.tasks.forEach((t: any, viec: number) => loiViec(t).forEach((l) => ra.push({ buoc: 2, goc, viec, loi: `${g}, ${coChu(t.title) ? `“${t.title}”` : `nhiệm vụ ${viec + 1}`}: ${l}.` })));
  });
  return ra;
}
/** Số câu đã gõ dở nhưng chưa đủ để lưu: rời trang là mất, nên phải hỏi trước. */
export const soCauDo = (d: any) => d.stations.flatMap((s: any) => s.tasks).filter((t: any) => t.type === 'quiz').flatMap((t: any) => t.content.questions || []).filter((q: any) => !cauDu(q) && (coChu(q.q) || luaChon(q).length)).length;
export const gocTrong = (s: any) => !s.tasks.length && !coChu(s.description) && !coChu(s.knowledge_text);
/** Bỏ các góc còn trống, luôn giữ ít nhất 2 góc. */
export function boGocTrong(stations: any[]) { let bo = Math.max(0, stations.length - 2); return [...stations].reverse().filter((s) => !(bo > 0 && gocTrong(s) && bo--)).reverse(); }

export function tomTat(t: any) {
  const n = t.type === 'quiz' ? (t.content.questions || []).length : t.type === 'practice' ? (t.content.steps || []).filter(coChu).length : 0;
  return [LOAI[t.type].ten, n ? `${n} ${t.type === 'quiz' ? 'câu' : 'bước'}` : '', `${+t.points || 0} điểm`].filter(Boolean).join(' · ');
}

// ── Xem thử như học sinh ──────────────────────────────────────
/** Nội dung đúng như học sinh sẽ nhận: bỏ câu chưa đủ, bỏ lựa chọn trống. */
export function noiDungHs(t: any) {
  const c = t.content || {};
  if (t.type === 'quiz') return { questions: (c.questions || []).filter(cauDu).map((q: any) => ({ q: q.q, options: luaChon(q) })) };
  if (t.type === 'practice') return { prompt: c.prompt || '', steps: (c.steps || []).filter(coChu) };
  return { prompt: c.prompt || '' };
}
const lam2 = (n: number) => Math.round(n * 100) / 100;
/** Chấm thử ngay trên máy, theo đúng cách máy chủ chấm. */
export function chamThu(t: any, answer: any) {
  const d = +t.points || 0;
  if (t.type === 'quiz') {
    const qs = (t.content.questions || []).filter(cauDu), detail = qs.map((q: any, i: number) => ({ correct: answer.choices?.[i] === (q.options as string[]).slice(0, q.answer).filter(coChu).length }));
    const correct = detail.filter((x: any) => x.correct).length;
    return { status: 'graded', score: qs.length ? lam2((d * correct) / qs.length) : 0, result: { correct, total: qs.length, detail } };
  }
  if (t.type === 'practice') { const n = (t.content.steps || []).filter(coChu).length, x = (answer.checked || []).filter(Boolean).length; return { status: 'graded', score: n ? lam2((d * x) / n) : d, result: {} }; }
  return { status: 'pending', score: null, result: null };
}
