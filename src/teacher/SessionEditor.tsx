import { useEffect, useState } from 'react';
import { api } from '../api';
import { Btn, DEFAULT_SCORING, ErrorBox, Loading, Modal, SCORING_LABEL, TYPE_LABEL, go, toast } from '../ui';
import { TeacherShell } from './TeacherHome';
import { TaoTuWord } from './TaoTuWord';

const EMOJIS = ['🔍', '✋', '🎨', '🌱', '📖', '✍️', '🧮', '🔬', '🎵', '🗺️', '💡', '🧩'];
const PERSONAS: Record<string, string> = { friendly: '😊 Thân thiện', coach: '🏅 Huấn luyện viên', explorer: '🧭 Nhà thám hiểm', calm: '🌿 Nhẹ nhàng' };

const blankTask = (type = 'quiz') => ({
  title: '', type, points: 10, scoring_mode: DEFAULT_SCORING[type], skills: [] as string[],
  content: type === 'quiz' ? { questions: [{ q: '', options: ['', '', ''], answer: 0, hint: '', skills: [] }] }
    : type === 'practice' ? { prompt: '', steps: [''] } : { prompt: '' },
});

export function SessionEditor({ id }: { id: string }) {
  const [d, setD] = useState<any>(null);
  const [classes, setClasses] = useState<any[]>([]);
  const [ai, setAi] = useState(false);
  const [err, setErr] = useState('');
  const [cur, setCur] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [botTest, setBotTest] = useState(false);
  const [tuWord, setTuWord] = useState(false);

  async function load() {
    try {
      const [s, me] = await Promise.all([api(`/api/teacher/sessions/${id}`, { as: 't' }), api('/api/teacher/me', { as: 't' })]);
      setD({ ...s.session, stations: s.stations, has_submissions: s.has_submissions });
      setClasses(me.classes); setAi(me.ai); setDirty(false);
    } catch (e: any) { setErr(e.message); }
  }
  useEffect(() => { void load(); }, [id]);
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f);
  }, [dirty]);

  if (err) return <div className="page"><ErrorBox text={err} /></div>;
  if (!d) return <Loading />;

  const upd = (patch: any) => { setD({ ...d, ...patch }); setDirty(true); };
  const st = d.stations[cur] || d.stations[0];
  const updSt = (patch: any) => upd({ stations: d.stations.map((s: any, i: number) => (i === cur ? { ...s, ...patch } : s)) });
  const updTask = (ti: number, patch: any) => updSt({ tasks: st.tasks.map((t: any, i: number) => (i === ti ? { ...t, ...patch } : t)) });

  async function save() {
    if (d.has_submissions && !confirm('Phiên đã có bài nộp. Nhiệm vụ/góc bị xoá sẽ mất luôn bài nộp của HS. Lưu tiếp?')) return;
    await api(`/api/teacher/sessions/${id}`, { as: 't', method: 'PUT', body: d });
    toast('Đã lưu'); await load();
  }

  const totalPts = d.stations.reduce((a: number, s: any) => a + s.tasks.reduce((b: number, t: any) => b + (+t.points || 0), 0), 0);

  return (
    <TeacherShell title="Soạn phiên" back="/gv" right={<>
      {dirty && <span className="badge warn">Chưa lưu</span>}
      <Btn onClick={save}>💾 Lưu</Btn>
      <Btn kind="soft" onClick={async () => { if (dirty) await save(); go(`/gv/phien/${id}/lop-hoc`); }}>▶️ Lên lớp</Btn>
    </>}>
      <section className="card">
        <div className="row wrap">
          <label className="grow">Tên phiên<input value={d.title} onChange={(e) => upd({ title: e.target.value })} /></label>
          <label>Môn<input value={d.subject || ''} onChange={(e) => upd({ subject: e.target.value })} /></label>
          <label>Lớp học<select value={d.class_id || ''} onChange={(e) => upd({ class_id: e.target.value || null })}>
            <option value="">— chưa chọn —</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            {d.class_id && !classes.some((c) => c.id === d.class_id) && <option value={d.class_id}>(lớp của GV chính)</option>}
          </select></label>
        </div>
        <h4>📱 Thiết bị trong lớp</h4>
        <div className="choice-row">
          {[['shared', '📱👥 Nhóm dùng chung 1 máy', 'Bật Quick Switch: bấm tên để đổi người làm bài, không cần đăng nhập lại'],
            ['individual', '📱 Mỗi em 1 máy', 'Mỗi em vào bằng mã phiên và chọn tên mình (hoặc mở từ OPEN-EDU)']].map(([v, t, h]) => (
            <button key={v} className={`choice ${d.device_mode === v ? 'on' : ''}`} onClick={() => upd({ device_mode: v })}><b>{t}</b><small>{h}</small></button>
          ))}
        </div>
        <h4>🔄 Luân chuyển góc</h4>
        <div className="row wrap">
          <div className="choice-row">
            {[['teacher_directed', '🧑‍🏫 Thầy/cô bấm chuyển', 'Linh hoạt, cho từng nhóm đi tiếp riêng'],
              ['fixed', '⏱️ Tự chuyển theo giờ', 'Hết giờ cả lớp tự sang góc tiếp']].map(([v, t, h]) => (
              <button key={v} className={`choice ${d.rotation_mode === v ? 'on' : ''}`} onClick={() => upd({ rotation_mode: v })}><b>{t}</b><small>{h}</small></button>
            ))}
          </div>
          <label>Phút mỗi góc<input type="number" min={1} max={90} value={d.rotation_minutes} onChange={(e) => upd({ rotation_minutes: +e.target.value })} /></label>
          <label>Số nhóm<input type="number" min={1} max={12} value={d.group_count} onChange={(e) => upd({ group_count: +e.target.value })} /></label>
        </div>
        <p className="muted">Tổng điểm phiên: <b>{totalPts}</b> — đây cũng là điểm tối đa của cột điểm gửi về OPEN-EDU.</p>
      </section>

      <div className="tabs">
        {d.stations.map((s: any, i: number) => (
          <button key={s.id || i} className={`tab ${i === cur ? 'on' : ''}`} onClick={() => setCur(i)}>{s.emoji} {s.name || `Góc ${i + 1}`} <small>({s.tasks.length})</small></button>
        ))}
        {d.stations.length < 10 && <button className="tab add" onClick={() => { upd({ stations: [...d.stations, { name: `Góc ${d.stations.length + 1}`, emoji: EMOJIS[d.stations.length % 12], tasks: [], bot_persona: 'friendly', bot_max_hints: 3 }] }); setCur(d.stations.length); }}>＋ Góc</button>}
        <button className="tab add" onClick={() => setTuWord(true)}>📄 Thêm từ Word</button>
      </div>

      <section className="card station-edit">
        <div className="row wrap">
          <label>Biểu tượng<select value={st.emoji} onChange={(e) => updSt({ emoji: e.target.value })}>{EMOJIS.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label className="grow">Tên góc<input value={st.name} onChange={(e) => updSt({ name: e.target.value })} /></label>
          <div className="row">
            <Btn kind="ghost" title="Chuyển góc sang trái" disabled={cur === 0} onClick={() => { const a = [...d.stations]; [a[cur - 1], a[cur]] = [a[cur], a[cur - 1]]; upd({ stations: a }); setCur(cur - 1); }}>◀</Btn>
            <Btn kind="ghost" title="Chuyển góc sang phải" disabled={cur === d.stations.length - 1} onClick={() => { const a = [...d.stations]; [a[cur + 1], a[cur]] = [a[cur], a[cur + 1]]; upd({ stations: a }); setCur(cur + 1); }}>▶</Btn>
            <Btn kind="danger" disabled={d.stations.length <= 2} onClick={() => { if (confirm(`Xoá ${st.name}?`)) { upd({ stations: d.stations.filter((_: any, i: number) => i !== cur) }); setCur(Math.max(0, cur - 1)); } }}>Xoá góc</Btn>
          </div>
        </div>
        <label>Hướng dẫn cho HS ở góc này<textarea rows={2} value={st.description || ''} onChange={(e) => updSt({ description: e.target.value })} placeholder="Các em đọc đoạn văn, gạch chân từ ngữ tả ngoại hình…" /></label>
        <label>📖 Kiến thức bài học (bot chỉ trả lời trong phạm vi này)<textarea rows={4} value={st.knowledge_text || ''} onChange={(e) => updSt({ knowledge_text: e.target.value })} placeholder="Dán nội dung bài, ghi nhớ, ví dụ…" /></label>
        <details>
          <summary>🤖 Cài đặt bot trợ giảng</summary>
          <div className="row wrap">
            <label>Tính cách<select value={st.bot_persona || 'friendly'} onChange={(e) => updSt({ bot_persona: e.target.value })}>{Object.entries(PERSONAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label>Số gợi ý tối đa<input type="number" min={0} max={10} value={st.bot_max_hints ?? 3} onChange={(e) => updSt({ bot_max_hints: +e.target.value })} /></label>
          </div>
          <label>Dặn thêm bot<textarea rows={2} value={st.bot_custom_prompt || ''} onChange={(e) => updSt({ bot_custom_prompt: e.target.value })} placeholder="Khen khi em dùng từ láy; nhắc em viết hoa tên riêng…" /></label>
          <label>Chủ đề không được nói<input value={st.bot_blocked_topics || ''} onChange={(e) => updSt({ bot_blocked_topics: e.target.value })} /></label>
          <Btn kind="soft" disabled={!st.id} title={st.id ? '' : 'Lưu trước rồi thử'} onClick={() => setBotTest(true)}>💬 Thử chat với bot</Btn>
        </details>

        <h3>Nhiệm vụ</h3>
        {st.tasks.map((t: any, ti: number) => (
          <TaskEditor key={t.id || ti} t={t} n={ti + 1} ai={ai} knowledge={st.knowledge_text || ''} subject={d.subject} grade={d.grade_level}
            onChange={(p) => updTask(ti, p)}
            onRemove={() => updSt({ tasks: st.tasks.filter((_: any, i: number) => i !== ti) })}
            onMove={(dir) => { const a = [...st.tasks]; const j = ti + dir; if (j < 0 || j >= a.length) return; [a[ti], a[j]] = [a[j], a[ti]]; updSt({ tasks: a }); }} />
        ))}
        <div className="row wrap">
          {Object.entries(TYPE_LABEL).map(([k, v]) => <Btn key={k} kind="soft" disabled={st.tasks.length >= 12} onClick={() => updSt({ tasks: [...st.tasks, blankTask(k)] })}>＋ {v}</Btn>)}
        </div>
      </section>
      <div className="sticky-save">{dirty && <Btn kind="big" onClick={save}>💾 Lưu thay đổi</Btn>}</div>
      {tuWord && <TaoTuWord dangSoan={d.stations} onClose={() => setTuWord(false)} onThem={(all) => { upd({ stations: all }); setCur(0); }} />}
      {botTest && st.id && <BotTester sessionId={id} station={st} onClose={() => setBotTest(false)} />}
    </TeacherShell>
  );
}

function TaskEditor({ t, n, ai, knowledge, subject, grade, onChange, onRemove, onMove }: {
  t: any; n: number; ai: boolean; knowledge: string; subject: string; grade: number;
  onChange: (p: any) => void; onRemove: () => void; onMove: (d: number) => void;
}) {
  const c = t.content || {};
  const setC = (p: any) => onChange({ content: { ...c, ...p } });
  const qs: any[] = c.questions || [];
  const setQ = (i: number, p: any) => setC({ questions: qs.map((q, j) => (j === i ? { ...q, ...p } : q)) });
  return (
    <div className="task-edit">
      <div className="row wrap">
        <b className="num">{n}</b>
        <label className="grow">Tên nhiệm vụ<input value={t.title} onChange={(e) => onChange({ title: e.target.value })} placeholder="Ví dụ: Chọn cách mở bài đúng" /></label>
        <label>Loại<select value={t.type} onChange={(e) => { const nt = blankTask(e.target.value); onChange({ type: e.target.value, content: nt.content, scoring_mode: DEFAULT_SCORING[e.target.value] }); }}>
          {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Điểm<input type="number" min={0} max={100} value={t.points} onChange={(e) => onChange({ points: +e.target.value })} style={{ width: 70 }} /></label>
        <div className="row">
          <button className="link" onClick={() => onMove(-1)} title="Lên">▲</button>
          <button className="link" onClick={() => onMove(1)} title="Xuống">▼</button>
          <button className="link danger" onClick={() => { if (confirm('Xoá nhiệm vụ này?')) onRemove(); }}>Xoá</button>
        </div>
      </div>
      <div className="choice-row small">
        {Object.entries(SCORING_LABEL).map(([k, v]) => (
          <button key={k} className={`choice ${t.scoring_mode === k ? 'on' : ''}`} onClick={() => onChange({ scoring_mode: k })}><b>{v.icon} {v.name}</b><small>{v.hint}</small></button>
        ))}
      </div>
      <label>Mã kĩ năng (theo Danh mục kĩ năng OPEN-EDU, cách nhau bởi dấu phẩy)
        <input value={Array.isArray(t.skills) ? t.skills.join(', ') : t.skills || ''} onChange={(e) => onChange({ skills: e.target.value })} placeholder="TV5-VIET-MOBAI" /></label>

      {t.type === 'quiz' && <>
        {qs.map((q, i) => (
          <div key={i} className="q-edit">
            <div className="row"><b>Câu {i + 1}</b><div className="spacer" /><button className="link danger" onClick={() => setC({ questions: qs.filter((_, j) => j !== i) })}>Xoá câu</button></div>
            <input value={q.q} onChange={(e) => setQ(i, { q: e.target.value })} placeholder="Nội dung câu hỏi" />
            {q.options.map((o: string, oi: number) => (
              <div key={oi} className="row opt">
                <input type="radio" name={`a-${n}-${i}`} checked={q.answer === oi} onChange={() => setQ(i, { answer: oi })} title="Đáp án đúng" />
                <input className="grow" value={o} onChange={(e) => setQ(i, { options: q.options.map((x: string, k: number) => (k === oi ? e.target.value : x)) })} placeholder={`Lựa chọn ${'ABCDE'[oi]}`} />
                {q.options.length > 2 && <button className="link" onClick={() => setQ(i, { options: q.options.filter((_: string, k: number) => k !== oi), answer: q.answer >= oi && q.answer > 0 ? q.answer - 1 : q.answer })}>✕</button>}
              </div>
            ))}
            {q.options.length < 5 && <button className="link" onClick={() => setQ(i, { options: [...q.options, ''] })}>＋ lựa chọn</button>}
            <input value={q.hint || ''} onChange={(e) => setQ(i, { hint: e.target.value })} placeholder="💡 Gợi ý (bot đưa dần, không lộ đáp án)" />
          </div>
        ))}
        <div className="row wrap">
          <Btn kind="soft" disabled={qs.length >= 15} onClick={() => setC({ questions: [...qs, { q: '', options: ['', '', ''], answer: 0, hint: '', skills: [] }] })}>＋ Câu hỏi</Btn>
          <Btn kind="soft" disabled={!ai} title={ai ? 'AI soạn từ ô Kiến thức của góc' : 'Cần GEMINI_API_KEY'} onClick={async () => {
            const r = await api('/api/teacher/ai/quiz', { as: 't', body: { knowledge, subject, grade, count: 5 } });
            setC({ questions: [...qs.filter((q) => q.q.trim()), ...r.questions] }); toast(`AI đã soạn ${r.questions.length} câu — thầy/cô kiểm tra lại nhé`);
          }}>✨ AI soạn câu hỏi</Btn>
        </div>
      </>}
      {t.type === 'short_answer' && <>
        <label>Đề bài<textarea rows={2} value={c.prompt || ''} onChange={(e) => setC({ prompt: e.target.value })} /></label>
        <label>Tiêu chí chấm (AI dựa vào để gợi ý điểm)<textarea rows={2} value={c.rubric || ''} onChange={(e) => setC({ rubric: e.target.value })} placeholder="Đủ 3 ý: giới thiệu, ngoại hình, tình cảm (mỗi ý ~3 điểm), viết đúng chính tả (1 điểm)" /></label>
        <label>Bài mẫu (không hiện cho HS)<textarea rows={2} value={c.sample || ''} onChange={(e) => setC({ sample: e.target.value })} /></label>
      </>}
      {t.type === 'practice' && <>
        <label>Yêu cầu<textarea rows={2} value={c.prompt || ''} onChange={(e) => setC({ prompt: e.target.value })} /></label>
        <label>Các bước (mỗi dòng một bước; HS tích khi làm xong)<textarea rows={4} value={(c.steps || []).join('\n')} onChange={(e) => setC({ steps: e.target.value.split('\n') })} /></label>
      </>}
      {t.type === 'photo' && <label>Yêu cầu chụp ảnh<textarea rows={2} value={c.prompt || ''} onChange={(e) => setC({ prompt: e.target.value })} placeholder="Chụp sơ đồ tư duy nhóm em vừa vẽ" /></label>}
    </div>
  );
}

function BotTester({ sessionId, station, onClose }: { sessionId: string; station: any; onClose: () => void }) {
  const [hist, setHist] = useState<{ role: string; content: string }[]>([]);
  const [msg, setMsg] = useState('');
  async function send() {
    if (!msg.trim()) return;
    const h = [...hist, { role: 'student', content: msg }];
    setHist(h); setMsg('');
    const r = await api(`/api/teacher/sessions/${sessionId}/test-bot`, { as: 't', body: { station_id: station.id, message: msg, history: hist, hint_no: h.filter((x) => x.role === 'bot' && x.content.startsWith('💡')).length } });
    setHist([...h, { role: 'bot', content: r.text + (r.ai ? '' : '  (chế độ không AI)') }]);
  }
  return (
    <Modal title={`Thử bot — ${station.name}`} onClose={onClose}>
      <p className="muted">Bot dùng bản ĐÃ LƯU của góc. Sửa xong nhớ bấm Lưu rồi thử lại.</p>
      <div className="chat-box">{hist.map((h, i) => <div key={i} className={`bubble ${h.role}`}>{h.content}</div>)}</div>
      <form className="row" onSubmit={(e) => e.preventDefault()}>
        <input className="grow" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Đóng vai HS hỏi bot…" />
        <Btn type="submit" onClick={send}>Gửi</Btn>
      </form>
    </Modal>
  );
}
