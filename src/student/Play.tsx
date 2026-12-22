import { useEffect, useRef, useState } from 'react';
import { api, deviceId, dropFailed, failedQueue, flushQueue, getToken, queueSize, retryFailed, setToken, submitWithQueue, uid } from '../api';
import { Btn, Countdown, Loading, Modal, SCORING_LABEL, compressImage, go, toast, useLoad } from '../ui';

function ding() {
  try {
    const a = new AudioContext(); const o = a.createOscillator(); const g = a.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(a.destination); g.gain.setValueAtTime(0.15, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.4); o.start(); o.stop(a.currentTime + 0.4);
  } catch { /* không có âm thanh */ }
}
const first = (name: string) => name.split(' ').pop() || name;

export function Play() {
  const hasToken = !!getToken('s');
  const lastMsg = useRef(0);
  const [inbox, setInbox] = useState<any[]>([]);
  const { data, error, reload, setData } = useLoad(async () => {
    if (queueSize()) void flushQueue();
    const r = await api(`/api/me/state?since_msg=0`, { as: 's' });
    const fresh = r.messages.filter((m: any) => m.from_teacher && m.id > lastMsg.current);
    if (lastMsg.current && fresh.length) {
      ding(); setInbox((x) => [...x, ...fresh].slice(-3));
      const ids = fresh.map((m: any) => m.id);
      setTimeout(() => setInbox((x) => x.filter((m) => !ids.includes(m.id))), 15000);
    }
    lastMsg.current = Math.max(lastMsg.current, ...r.messages.map((m: any) => m.id), 0) || lastMsg.current || -1;
    return r;
  }, [], 4000);
  const [openTask, setOpenTask] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => { if (!hasToken) go('/vao'); }, [hasToken]);
  if (!hasToken) return null;
  if (error && !data) {
    if (/vào lại|đặt lại|không còn/.test(error)) return <div className="center-page kid"><div className="card narrow"><p>{error}</p><Btn onClick={() => { setToken('s', null); go('/vao'); }}>Nhập mã phiên</Btn></div></div>;
    return <div className="center-page"><div className="card narrow"><p>📡 {error}</p><Btn onClick={reload}>Thử lại</Btn></div></div>;
  }
  if (!data) return <Loading />;

  const s = data.session;
  const g = data.group;
  const shared = data.kind === 'g';
  const failed = failedQueue();
  const active = g?.members.find((m: any) => m.id === g.active_student_id) || null;
  const meId = shared ? g?.active_student_id : data.me?.id;

  async function switchTo(id: string) {
    setData({ ...data, group: { ...g, active_student_id: id } });
    try { const r = await api('/api/me/switch', { as: 's', body: { student_id: id, device_id: deviceId() } }); setToken('s', r.token); }
    catch (e: any) { toast(e.message, 'err'); }
    reload();
  }

  return (
    <div className="play">
      <header className="play-top">
        <div className="row between">
          <div><b>{g ? `${g.emoji} ${g.name}` : s.title}</b>{!online && <span className="badge warn">📡 Mất mạng — bài vẫn được lưu</span>}{queueSize() > 0 && online && <span className="badge soft">⏳ Đang gửi {queueSize()} bài</span>}</div>
          <div className="row">{s.status === 'running' && <Countdown endsAt={s.ends_at} serverNow={s.server_now} />}
            <button className="link" onClick={() => go('/hs/ho-so')}>🏅</button></div>
        </div>
        {shared && g && (
          <div className="switch-bar" role="tablist" aria-label="Ai đang làm bài">
            {g.members.map((m: any) => (
              <button key={m.id} role="tab" aria-selected={m.id === g.active_student_id} className={`avatar ${m.id === g.active_student_id ? 'on' : ''}`} onClick={() => switchTo(m.id)}>
                <span className="face">{m.role === 'leader' ? '👑' : m.role === 'secretary' ? '📝' : '🙂'}</span>{first(m.name)}
              </button>
            ))}
          </div>
        )}
        {!shared && data.me && <p className="muted">Xin chào <b>{data.me.name}</b> · ⭐ {data.me.xp} XP</p>}
      </header>

      {failed.length > 0 && (
        <div className="card err-box" role="alert">
          <p>⚠️ {failed.length} bài chưa gửi được: {failed[0].failed} Bài vẫn còn trên máy, em báo thầy/cô nhé.</p>
          <div className="row wrap">
            <Btn kind="soft" onClick={async () => { await retryFailed(); await reload(); }}>Gửi lại</Btn>
            <Btn kind="ghost" onClick={() => { if (confirm('Bỏ các bài chưa gửi được? Không lấy lại được.')) { dropFailed(); return reload(); } }}>Bỏ</Btn>
          </div>
        </div>
      )}

      {inbox.length > 0 && <div className="inbox">{inbox.map((m) => (
        <div key={m.id} className="teacher-msg" onClick={() => setInbox((x) => x.filter((y) => y.id !== m.id))}>📣 <b>{m.sender_name}:</b> {m.content} <small>(chạm để ẩn)</small></div>
      ))}</div>}

      {s.status === 'ended' && <div className="card big-msg">🏁 Phiên học đã kết thúc. Cảm ơn các em!<br /><Btn onClick={() => go('/hs/ho-so')}>Xem điểm và huy hiệu</Btn></div>}
      {(s.status === 'lobby' || s.status === 'draft') && <div className="card big-msg"><span className="bounce">🦉</span> Chờ thầy/cô bắt đầu nhé…{g && <p>Em ở <b>{g.emoji} {g.name}</b></p>}</div>}
      {s.status === 'running' && !g && <div className="card big-msg">Thầy/cô đang xếp nhóm cho em…</div>}
      {data.finished_all && <div className="card big-msg">🎉 Nhóm em đã đi hết các góc! Chờ thầy/cô nhé.</div>}

      {data.station && (
        <main className="station">
          <div className="station-head">
            <span className="big-emoji">{data.station.emoji}</span>
            <div><small>Góc {data.station.index}/{s.station_count}</small><h2>{data.station.name}</h2></div>
          </div>
          {data.station.description && <p className="station-desc">{data.station.description}</p>}
          {shared && <p className="who-now">{active ? <>Đang làm: <b>{active.name}</b></> : <>👆 Bấm tên em ở trên trước khi làm bài</>}</p>}

          <div className="tasks">
            {data.tasks.map((t: any, i: number) => {
              const doneFor = Object.keys(t.results);
              const mine = meId ? t.results[meId] : null;
              const pending = t.submissions.some((x: any) => x.status === 'pending');
              const groupDone = t.scoring_mode !== 'individual' && t.submissions.length > 0;
              return (
                <div key={t.id} className={`task-card ${openTask === t.id ? 'open' : ''}`}>
                  <button className="task-head" onClick={() => setOpenTask(openTask === t.id ? null : t.id)}>
                    <span className="task-num">{mine || groupDone ? '✅' : pending ? '⏳' : i + 1}</span>
                    <span className="grow"><b>{t.title}</b><small>{SCORING_LABEL[t.scoring_mode].icon} {SCORING_LABEL[t.scoring_mode].name} · {t.points} điểm</small></span>
                    {g && t.scoring_mode === 'individual' && <span className="dots">{g.members.map((m: any) => <i key={m.id} className={doneFor.includes(m.id) ? 'on' : ''} title={m.name} />)}</span>}
                  </button>
                  {openTask === t.id && <TaskDoer key={`${t.id}:${meId}`} task={t} group={g} meId={meId} shared={shared} onDone={reload} />}
                </div>
              );
            })}
          </div>

          <Chat stationId={data.station.id} studentId={meId} studentName={active?.name || data.me?.name} />
        </main>
      )}

      {g && s.status === 'running' && (
        <button className={`help-fab ${g.help ? 'on' : ''}`} onClick={() => setHelp(true)}>{g.help ? '🙋 Đã báo thầy/cô' : '🙋 Nhắn thầy/cô'}</button>
      )}
      {help && <HelpModal onClose={() => { setHelp(false); reload(); }} />}
    </div>
  );
}

function TaskDoer({ task, group, meId, shared, onDone }: { task: any; group: any; meId: string | null; shared: boolean; onDone: () => void }) {
  const c = task.content;
  const [choices, setChoices] = useState<(number | null)[]>(() => (c.questions || []).map(() => null));
  const [text, setText] = useState('');
  const [checked, setChecked] = useState<boolean[]>(() => (c.steps || []).map(() => false));
  const [note, setNote] = useState('');
  const [img, setImg] = useState('');
  const [tagged, setTagged] = useState<Set<string>>(() => new Set(meId ? [meId] : []));
  const [result, setResult] = useState<any>(null);
  const me = group?.members.find((m: any) => m.id === meId);
  const isLeaderMode = task.scoring_mode === 'group_leader_tag';
  const leaderOk = !group?.has_leader || (me && me.role !== 'member');
  // bài nộp gần nhất có tên em (máy chung: của bạn đang cầm máy)
  const latest = task.submissions.find((x: any) => !meId || x.for.includes(meId)) || null;

  async function submit() {
    if (task.scoring_mode === 'individual' && !meId) throw new Error('Bấm tên em ở thanh trên cùng trước nhé.');
    if (isLeaderMode && !leaderOk) throw new Error('Nhiệm vụ này nhóm trưởng nộp. Bấm tên nhóm trưởng 👑 ở trên.');
    const answer = task.type === 'quiz' ? { choices } : task.type === 'short_answer' ? { text } : task.type === 'practice' ? { checked, note } : { image: img, note };
    if (task.type === 'quiz' && choices.some((x) => x === null) && !confirm('Còn câu chưa chọn. Nộp luôn?')) return;
    if (task.type === 'photo' && !img) throw new Error('Em chụp ảnh trước nhé.');
    const r = await submitWithQueue('/api/me/submit', { task_id: task.id, answer, tagged_ids: [...tagged], student_id: meId, client_id: uid() });
    if (r.queued) { toast('📡 Chưa gửi được: bài đã lưu trên máy, sẽ tự gửi lại'); return; }
    setResult(r.data);
    if (r.data.status === 'graded') toast(`🎉 +${r.data.score} điểm`);
    else toast('📨 Đã nộp, chờ thầy/cô chấm');
    onDone();
  }

  return (
    <div className="task-body">
      <p className="scoring-hint">{SCORING_LABEL[task.scoring_mode].hint}</p>
      {task.type === 'quiz' && (c.questions || []).map((q: any, i: number) => (
        <div key={i} className="question">
          <p><b>Câu {i + 1}.</b> {q.q}</p>
          <div className="options">
            {q.options.map((o: string, oi: number) => {
              const d = result?.result?.detail?.[i];
              const cls = d ? (choices[i] === oi ? (d.correct ? 'right' : 'wrong') : '') : choices[i] === oi ? 'on' : '';
              return <button key={oi} className={`opt ${cls}`} disabled={!!result} onClick={() => setChoices(choices.map((x, k) => (k === i ? oi : x)))}><b>{'ABCDE'[oi]}</b> {o}</button>;
            })}
          </div>
        </div>
      ))}
      {task.type === 'short_answer' && <>
        <p className="prompt">{c.prompt}</p>
        <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Em viết câu trả lời ở đây…" />
        <small className="muted">{text.trim().split(/\s+/).filter(Boolean).length} chữ</small>
      </>}
      {task.type === 'practice' && <>
        {c.prompt && <p className="prompt">{c.prompt}</p>}
        {(c.steps || []).map((st: string, i: number) => (
          <label key={i} className="step"><input type="checkbox" checked={checked[i]} onChange={() => setChecked(checked.map((x, k) => (k === i ? !x : x)))} /> {st}</label>
        ))}
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú (không bắt buộc)" />
      </>}
      {task.type === 'photo' && <>
        <p className="prompt">{c.prompt}</p>
        <label className="btn soft file-btn">📷 Chụp / chọn ảnh
          <input type="file" accept="image/*" capture="environment" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) setImg(await compressImage(f)); }} />
        </label>
        {img && <img src={img} alt="Ảnh sẽ nộp" className="sub-img" />}
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú (không bắt buộc)" />
      </>}

      {isLeaderMode && group && (
        <div className="tagger">
          <p>👑 Nộp bài này cho bạn nào đã làm?</p>
          <div className="row wrap">{group.members.map((m: any) => (
            <label key={m.id} className={`chip ${tagged.has(m.id) ? 'on' : ''}`}><input type="checkbox" checked={tagged.has(m.id)} onChange={() => { const n = new Set(tagged); n.has(m.id) ? n.delete(m.id) : n.add(m.id); setTagged(n); }} />{first(m.name)}</label>
          ))}</div>
        </div>
      )}

      {result?.status === 'graded' && task.type === 'quiz' && <p className="result">Đúng {result.result.correct}/{result.result.total} câu · +{result.score} điểm {result.result.correct === result.result.total ? '🌟' : '— em có thể làm lại để cải thiện'}</p>}
      {latest?.status === 'graded' && task.type !== 'quiz' && (
        <p className="result">✅ Thầy/cô đã chấm: <b>{latest.score}/{task.points}</b>{latest.feedback && <> — 💬 {latest.feedback}</>}</p>
      )}
      {latest?.status === 'pending' && (
        <p className="result">📨 Đã nộp, chờ thầy/cô chấm.{latest.feedback && <> 🤖 Bot nhận xét: {latest.feedback}</>}</p>
      )}
      {result?.status === 'pending' && !latest && <p className="result">📨 Đã nộp. Thầy/cô sẽ chấm sau.</p>}

      <div className="row wrap">
        {result && task.type === 'quiz'
          ? <Btn kind="soft" onClick={() => { setResult(null); setChoices(choices.map(() => null)); }}>🔁 Làm lại</Btn>
          : <Btn kind="big" onClick={submit}>
            {task.scoring_mode === 'individual' ? `✅ Nộp bài${shared && me ? ` cho ${first(me.name)}` : ''}`
              : task.scoring_mode === 'group_equal' ? '✅ Nộp cho cả nhóm'
              : `✅ Nộp cho: ${group?.members.filter((m: any) => tagged.has(m.id)).map((m: any) => first(m.name)).join(', ') || '…'}`}
          </Btn>}
      </div>
    </div>
  );
}

function Chat({ stationId, studentId, studentName }: { stationId: string; studentId: string | null; studentName?: string }) {
  const { data, setData } = useLoad(() => (studentId ? api(`/api/me/chat?station_id=${stationId}`, { as: 's' }) : Promise.resolve({ chats: [] })), [stationId, studentId]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.scrollTo(0, box.current.scrollHeight); }, [data]);
  const chats = data?.chats || [];
  async function send() {
    const m = msg.trim();
    if (!m || busy) return;
    setBusy(true); setMsg('');
    setData({ chats: [...chats, { id: 'tmp', role: 'student', content: m }] });
    try {
      const r = await api('/api/me/chat', { as: 's', body: { station_id: stationId, message: m } });
      setData({ chats: [...chats, { id: 'a' + Date.now(), role: 'student', content: m }, { id: 'b' + Date.now(), role: 'bot', content: r.text }] });
    } catch (e: any) { toast(e.message, 'err'); setData({ chats }); setMsg(m); }
    finally { setBusy(false); }
  }
  return (
    <section className="chat">
      <h3>🤖 Hỏi trợ giảng {studentName ? <small>(đang hỏi: {first(studentName)})</small> : null}</h3>
      {!studentId ? <p className="muted">Bấm tên em ở trên để hỏi bot nhé.</p> : <>
        <div className="chat-box" ref={box}>
          {!chats.length && <div className="bubble bot">Chào em! Mình là trợ giảng của góc này. Em cần gợi ý thì hỏi mình nhé 😊</div>}
          {chats.map((c: any) => <div key={c.id} className={`bubble ${c.role}`}>{c.content}</div>)}
          {busy && <div className="bubble bot typing">…</div>}
        </div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <input className="grow" value={msg} maxLength={500} onChange={(e) => setMsg(e.target.value)} placeholder="Em hỏi bot ở đây…" />
          <button className="btn primary" type="submit" disabled={busy || !msg.trim()}>Gửi</button>
          <button className="btn soft" type="button" disabled={busy} onClick={() => { setMsg('Cho em xin gợi ý'); }}>💡</button>
        </form>
      </>}
    </section>
  );
}

function HelpModal({ onClose }: { onClose: () => void }) {
  const [t, setT] = useState('');
  const quick = ['Nhóm em chưa hiểu nhiệm vụ', 'Máy bị lỗi', 'Nhóm em xong rồi ạ', 'Nhóm em cần thêm thời gian'];
  return (
    <Modal title="🙋 Nhắn thầy/cô" onClose={onClose}>
      <div className="row wrap">{quick.map((q) => <button key={q} className={`chip ${t === q ? 'on' : ''}`} onClick={() => setT(q)}>{q}</button>)}</div>
      <textarea rows={3} value={t} onChange={(e) => setT(e.target.value)} placeholder="Hoặc em tự viết…" />
      <Btn kind="big" onClick={async () => { if (t.trim()) await api('/api/me/message', { as: 's', body: { content: t } }); else await api('/api/me/help', { as: 's', body: {} }); toast('Đã báo thầy/cô'); onClose(); }}>Gửi</Btn>
    </Modal>
  );
}
