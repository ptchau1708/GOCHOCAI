import { useEffect, useState } from 'react';
import { api } from '../api';
import { Btn, Countdown, ErrorBox, Loading, Modal, SCORING_LABEL, go, toast, useLoad } from '../ui';
import { TeacherShell } from './TeacherHome';

export function LiveClass({ id }: { id: string }) {
  const { data, error, reload } = useLoad(() => api(`/api/teacher/sessions/${id}/live`, { as: 't' }), [id], 4000);
  const [tv, setTv] = useState(false);
  const [grading, setGrading] = useState(false);
  const [chats, setChats] = useState<string | null | undefined>(undefined);
  const [msgTo, setMsgTo] = useState<{ id: string | null; name: string } | null>(null);
  if (error && !data) return <div className="page"><ErrorBox text={error} onRetry={reload} /></div>;
  if (!data) return <Loading />;
  const s = data.session;
  const call = async (path: string, body: any = {}) => { await api(`/api/teacher/sessions/${id}/${path}`, { as: 't', body }); await reload(); };
  const joinUrl = `${location.origin}/#/vao/${s.join_code}`;

  return (
    <TeacherShell title={s.title} back="/gv" right={<>
      {s.status === 'running' && <Countdown endsAt={s.ends_at} serverNow={s.server_now} />}
      <Btn kind="ghost" onClick={() => go(`/gv/phien/${id}`)}>✏️ Soạn</Btn>
      <Btn kind="ghost" onClick={() => setTv(true)}>📺 Chiếu mã</Btn>
    </>}>
      <section className="card status-bar">
        <div><span className="muted">Mã vào lớp</span><b className="code big">{s.join_code}</b></div>
        <div><span className="muted">Mã dự giờ</span><b className="code">{s.observer_code}</b></div>
        <div><span className="muted">Lớp</span><b>{s.class_name || '—'}</b></div>
        <div><span className="muted">Thiết bị</span><b>{s.device_mode === 'shared' ? '📱👥 Máy chung' : '📱 Máy riêng'}</b></div>
        <div><span className="muted">Trạng thái</span><b>{{ draft: 'Nháp', lobby: 'Phòng chờ', running: `Vòng ${s.round + 1}`, ended: 'Đã kết thúc' }[s.status as string]}</b></div>
        <div className="row wrap">
          {(s.status === 'draft' || s.status === 'ended') && <Btn onClick={() => call('open')}>🚪 Mở phòng chờ</Btn>}
          {s.status === 'lobby' && <Btn kind="big" disabled={!data.groups.length} onClick={() => call('start')}>▶️ Bắt đầu</Btn>}
          {s.status === 'running' && <Btn onClick={() => call('next-round')}>⏭️ Chuyển góc cả lớp</Btn>}
          {s.status !== 'ended' && s.status !== 'draft' && <Btn kind="danger" onClick={async () => {
            if (!confirm('Kết thúc phiên? HS sẽ không nộp bài được nữa; điểm được gửi về OPEN-EDU.')) return;
            const r = await api(`/api/teacher/sessions/${id}/end`, { as: 't', body: {} });
            if (r.lti && !r.lti.skipped) toast(`Đã gửi ${r.lti.sent} mục về nền tảng${r.lti.failed ? `, ${r.lti.failed} lỗi — sẽ gửi lại` : ''}`);
            go(`/gv/phien/${id}/bao-cao`);
          }}>🏁 Kết thúc</Btn>}
          {s.status === 'ended' && <Btn onClick={() => go(`/gv/phien/${id}/bao-cao`)}>📈 Xem báo cáo</Btn>}
        </div>
      </section>

      {(s.status === 'draft' || s.status === 'lobby') && <Lobby id={id} data={data} reload={reload} />}

      {s.status === 'running' && (
        <section>
          <div className="row between">
            <h2>Các nhóm</h2>
            <div className="row">
              {data.pending_grading > 0 && <Btn onClick={() => setGrading(true)}>✍️ Chấm bài ({data.pending_grading})</Btn>}
              <Btn kind="ghost" onClick={() => setGrading(true)}>📂 Bài nộp</Btn>
              <Btn kind="ghost" onClick={() => setChats(null)}>💬 Xem chat bot</Btn>
              <Btn kind="ghost" onClick={() => setMsgTo({ id: null, name: 'cả lớp' })}>📢 Nhắn cả lớp</Btn>
            </div>
          </div>
          <div className="grid">
            {data.groups.map((g: any) => {
              const st = data.stations.find((x: any) => x.id === g.station_id);
              return (
                <div key={g.id} className={`card group-card ${g.help ? 'help' : ''}`}>
                  <div className="row between"><h3>{g.emoji} {g.name}</h3>{g.help && <span className="badge warn">🙋 Cần giúp</span>}</div>
                  <p className="station-pill">{g.finished_all ? '🎉 Đã đi hết các góc' : st ? `${st.emoji} ${st.name}` : '—'}</p>
                  {!g.finished_all && <div className="progress"><div style={{ width: `${g.progress.total ? (100 * g.progress.done) / g.progress.total : 0}%` }} /><span>{g.progress.done}/{g.progress.total} nhiệm vụ</span></div>}
                  <ul className="members">
                    {g.members.map((m: any) => (
                      <li key={m.id} className={m.id === g.active_student_id && s.device_mode === 'shared' ? 'active' : ''}>
                        {m.role === 'leader' ? '👑 ' : m.role === 'secretary' ? '📝 ' : ''}{m.name}<span className="muted"> · {m.score}đ</span>
                        {m.id === g.active_student_id && s.device_mode === 'shared' && <span className="badge soft">đang dùng máy</span>}
                      </li>
                    ))}
                  </ul>
                  <div className="row wrap">
                    <Btn kind="soft" onClick={() => setMsgTo({ id: g.id, name: g.name })}>✉️ Nhắn</Btn>
                    {g.help && <Btn kind="soft" onClick={async () => { await api(`/api/teacher/groups/${g.id}/clear-help`, { as: 't', body: {} }); reload(); }}>✔ Đã giúp</Btn>}
                    <Btn kind="ghost" title="Cho riêng nhóm này sang góc tiếp" onClick={() => call('next-round', { group_id: g.id })}>⏩</Btn>
                    <Btn kind="ghost" title="Đưa nhóm về góc trước" onClick={() => call('next-round', { group_id: g.id, back: true })}>⏪</Btn>
                    <Btn kind="ghost" title="Xem chat bot của nhóm" onClick={() => setChats(g.id)}>💬</Btn>
                    {s.device_mode === 'shared' && <Btn kind="ghost" title="Đăng xuất máy của nhóm (khi mất máy, đổi máy)" onClick={async () => {
                      if (!confirm(`Đặt lại máy của ${g.name}? Nhóm phải nhập lại mã phiên.`)) return;
                      await api(`/api/teacher/groups/${g.id}/reset-device`, { as: 't', body: {} }); reload();
                    }}>🔄</Btn>}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {s.status === 'ended' && (
        <section className="card row between">
          <span>{data.pending_grading > 0 ? <>Còn <b>{data.pending_grading}</b> bài chờ chấm. Chấm xong, điểm tự cập nhật sang OPEN-EDU.</> : 'Đã chấm hết các bài.'}</span>
          <div className="row">
            <Btn kind={data.pending_grading > 0 ? 'primary' : 'ghost'} onClick={() => setGrading(true)}>{data.pending_grading > 0 ? `✍️ Chấm bài (${data.pending_grading})` : '📂 Bài nộp'}</Btn>
            <Btn kind="ghost" onClick={() => setChats(null)}>💬 Xem chat bot</Btn>
          </div>
        </section>
      )}

      <div className="two-col">
        <section className="card">
          <h3>✉️ Tin nhắn</h3>
          <div className="msg-list">
            {data.messages.length === 0 && <p className="muted">Chưa có tin nhắn.</p>}
            {data.messages.map((m: any) => (
              <div key={m.id} className={`msg ${m.from_teacher ? 'me' : ''}`}>
                <small>{m.from_teacher ? `Thầy/cô → ${m.group_name || 'cả lớp'}` : `${m.sender_name} (${m.group_name})`}</small>
                <div>{m.content}</div>
                {!m.from_teacher && m.group_id && <button className="link" onClick={() => setMsgTo({ id: m.group_id, name: m.group_name })}>Trả lời</button>}
              </div>
            ))}
          </div>
        </section>
        <LtiPanel id={id} lti={data.lti} />
      </div>

      {tv && <TvCode code={s.join_code} url={joinUrl} title={s.title} onClose={() => setTv(false)} />}
      {grading && <Grading id={id} onClose={() => { setGrading(false); reload(); }} />}
      {chats !== undefined && <Chats id={id} groupId={chats} onClose={() => setChats(undefined)} />}
      {msgTo && <SendMsg id={id} to={msgTo} onClose={() => { setMsgTo(null); reload(); }} />}
    </TeacherShell>
  );
}

function Lobby({ id, data, reload }: { id: string; data: any; reload: () => void }) {
  const s = data.session;
  const [absent, setAbsent] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState(s.grouping_mode === 'random' ? 'random' : 'gender_balanced');
  const [count, setCount] = useState(s.group_count || 4);
  const [edit, setEdit] = useState<any[] | null>(null);
  const groups = edit || data.groups;
  const grouped = new Set(data.groups.flatMap((g: any) => g.members.map((m: any) => m.id)));
  const ungrouped = data.roster.filter((r: any) => !grouped.has(r.id));

  function move(studentId: string, toGroup: string) {
    const base = (edit || data.groups).map((g: any) => ({ ...g, members: g.members.filter((m: any) => m.id !== studentId) }));
    const st = data.roster.find((r: any) => r.id === studentId) || data.groups.flatMap((g: any) => g.members).find((m: any) => m.id === studentId);
    const old = data.groups.flatMap((g: any) => g.members).find((m: any) => m.id === studentId);
    setEdit(base.map((g: any) => (g.id === toGroup ? { ...g, members: [...g.members, { id: studentId, name: st.display_name || st.name, role: old?.role || 'member' }] } : g)));
  }
  function setRole(gid: string, sid: string, role: string) {
    const base = edit || data.groups;
    setEdit(base.map((g: any) => (g.id !== gid ? g : { ...g, members: g.members.map((m: any) => (m.id === sid ? { ...m, role } : role === 'leader' && m.role === 'leader' ? { ...m, role: 'member' } : m)) })));
  }
  async function saveEdit() {
    await api(`/api/teacher/sessions/${id}/groups`, { as: 't', method: 'PUT', body: { groups: edit!.map((g) => ({ id: g.id, name: g.name, emoji: g.emoji, start_offset: g.start_offset, members: g.members.map((m: any) => ({ student_id: m.id, role: m.role })) })) } });
    setEdit(null); toast('Đã lưu nhóm'); reload();
  }

  if (!s.class_id) return <div className="card info">Phiên chưa gắn lớp. Vào <b>✏️ Soạn</b> chọn lớp trước, hoặc giao bài qua OPEN-EDU (Chọn bài trong app) để tự gắn lớp.</div>;
  return (
    <section className="two-col">
      <div className="card">
        <h3>🚪 Phòng chờ — {data.roster.length} HS trong lớp</h3>
        <p className="muted">Bỏ tích các em vắng. HS mở từ OPEN-EDU sẽ tự xuất hiện (bấm 🔄 để cập nhật).</p>
        <div className="roster">
          {data.roster.map((r: any) => (
            <label key={r.id} className={`chip ${absent.has(r.id) ? 'off' : ''}`}>
              <input type="checkbox" checked={!absent.has(r.id)} onChange={() => { const a = new Set(absent); a.has(r.id) ? a.delete(r.id) : a.add(r.id); setAbsent(a); }} />
              {r.gender === 'female' ? '👧' : r.gender === 'male' ? '👦' : '🙂'} {r.display_name}
            </label>
          ))}
        </div>
        <div className="row wrap">
          <label>Cách chia<select value={mode} onChange={(e) => setMode(e.target.value)}><option value="gender_balanced">⚖️ Cân bằng nam/nữ</option><option value="random">🎲 Ngẫu nhiên</option></select></label>
          <label>Số nhóm<input type="number" min={1} max={12} value={count} onChange={(e) => setCount(+e.target.value)} /></label>
          <Btn onClick={async () => {
            if (data.groups.length && !confirm('Chia lại sẽ thay nhóm cũ. Tiếp tục?')) return;
            await api(`/api/teacher/sessions/${id}/groups`, { as: 't', body: { mode, count, absent: [...absent] } }); setEdit(null); reload();
          }}>🎲 Chia nhóm</Btn>
          <Btn kind="ghost" onClick={reload}>🔄</Btn>
        </div>
        <p className="muted">Bạn đầu danh sách mỗi nhóm được chọn làm nhóm trưởng 👑; thầy/cô đổi ở bên phải.</p>
      </div>
      <div className="card">
        <div className="row between"><h3>Nhóm ({groups.length})</h3>{edit && <Btn onClick={saveEdit}>💾 Lưu nhóm</Btn>}</div>
        {ungrouped.length > 0 && data.groups.length > 0 && <p className="info">Chưa có nhóm: {ungrouped.map((u: any) => u.display_name).join(', ')} — chọn nhóm cho các em ở ô “Chuyển”.</p>}
        {groups.map((g: any) => (
          <div key={g.id} className="lobby-group">
            <b>{g.emoji} {g.name}</b> <small className="muted">(xuất phát ở góc {(g.start_offset % (data.stations.length || 1)) + 1})</small>
            <ul>{g.members.map((m: any) => (
              <li key={m.id} className="row">
                <span className="grow">{m.name}</span>
                <select value={m.role} onChange={(e) => setRole(g.id, m.id, e.target.value)}><option value="member">Thành viên</option><option value="leader">👑 Nhóm trưởng</option><option value="secretary">📝 Thư kí</option></select>
                <select value="" onChange={(e) => e.target.value && move(m.id, e.target.value)}><option value="">Chuyển…</option>{groups.filter((x: any) => x.id !== g.id).map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              </li>))}</ul>
          </div>
        ))}
        {ungrouped.length > 0 && data.groups.length > 0 && (
          <div className="lobby-group"><b>Chưa có nhóm</b><ul>{ungrouped.map((u: any) => (
            <li key={u.id} className="row"><span className="grow">{u.display_name}</span>
              <select value="" onChange={(e) => e.target.value && move(u.id, e.target.value)}><option value="">Vào nhóm…</option>{groups.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></li>))}</ul></div>
        )}
      </div>
    </section>
  );
}

export function Grading({ id, onClose }: { id: string; onClose: () => void }) {
  const [all, setAll] = useState(false);
  const { data, reload } = useLoad(() => api(`/api/teacher/sessions/${id}/submissions${all ? '' : '?status=pending'}`, { as: 't' }), [id, all]);
  return (
    <Modal title="Chấm bài" onClose={onClose} wide>
      <label className="row"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Xem cả bài đã chấm (tự luận, ảnh, thực hành)</label>
      {!data ? <Loading /> : !data.submissions.length ? <p className="muted">Không còn bài chờ chấm 🎉</p> : data.submissions.map((sb: any) => <GradeItem key={sb.id} sb={sb} onDone={reload} />)}
    </Modal>
  );
}

function GradeItem({ sb, onDone }: { sb: any; onDone: () => void }) {
  const [score, setScore] = useState<string>(sb.score ?? sb.ai_suggestion?.score ?? '');
  const [fb, setFb] = useState<string>(sb.feedback || sb.ai_suggestion?.feedback || '');
  return (
    <div className={`card grade-item ${sb.status}`}>
      <div className="row between"><b>{sb.station_name} · {sb.task_title}</b><span className="badge">{SCORING_LABEL[sb.scoring_mode].icon} {sb.group_name}</span></div>
      <p className="muted">Nộp bởi {sb.submitted_by_name || '—'} · cho: {sb.for_names.join(', ')}</p>
      {sb.answer?.text && <blockquote>{sb.answer.text}</blockquote>}
      {sb.answer?.image && <img src={sb.answer.image} alt="Ảnh HS nộp" className="sub-img" />}
      {sb.answer?.image_deleted && <p className="muted">🗑️ Ảnh đã được xoá khi dọn dữ liệu cũ.</p>}
      {sb.answer?.checked && <p>Đã tích {sb.answer.checked.filter(Boolean).length}/{(sb.content.steps || []).length} bước {sb.answer.note && `— “${sb.answer.note}”`}</p>}
      {sb.answer?.note && (sb.answer?.image || sb.answer?.image_deleted) && <p>Ghi chú: {sb.answer.note}</p>}
      {sb.ai_suggestion && <p className="info">🤖 AI gợi ý: <b>{sb.ai_suggestion.score}/{sb.max_score}</b> — {sb.ai_suggestion.feedback}</p>}
      <div className="row wrap">
        <label>Điểm (/{sb.max_score})<input type="number" step={0.5} min={0} max={sb.max_score} value={score} onChange={(e) => setScore(e.target.value)} style={{ width: 90 }} /></label>
        <label className="grow">Nhận xét cho HS<input value={fb} onChange={(e) => setFb(e.target.value)} /></label>
        <Btn disabled={String(score).trim() === ''} onClick={async () => { await api(`/api/teacher/submissions/${sb.id}/grade`, { as: 't', body: { score: Number(score), feedback: fb } }); toast('Đã chấm'); onDone(); }}>✔ {sb.status === 'pending' ? 'Chấm' : 'Chấm lại'}</Btn>
      </div>
    </div>
  );
}

function Chats({ id, groupId, onClose }: { id: string; groupId: string | null; onClose: () => void }) {
  const { data } = useLoad(() => api(`/api/teacher/sessions/${id}/chats${groupId ? `?group_id=${groupId}` : ''}`, { as: 't' }), [id, groupId], 6000);
  return (
    <Modal title="Nhật kí chat với bot" onClose={onClose} wide>
      <p className="muted">Thầy/cô xem lại để phát hiện em hiểu sai hoặc bot trả lời chưa đúng.</p>
      {!data ? <Loading /> : <div className="chat-box tall">{data.chats.map((c: any) => (
        <div key={c.id} className={`bubble ${c.role}`}><small>{c.role === 'bot' ? `🤖 ${c.station_name}` : `${c.student_name} · ${c.group_name}`}</small>{c.content}</div>
      ))}{!data.chats.length && <p className="muted">Chưa có.</p>}</div>}
    </Modal>
  );
}

function SendMsg({ id, to, onClose }: { id: string; to: { id: string | null; name: string }; onClose: () => void }) {
  const [t, setT] = useState('');
  const quick = ['Các em làm tốt lắm! 👏', 'Nhóm đọc lại yêu cầu nhé.', 'Còn 2 phút, các em hoàn thành nhé!', 'Thầy/cô tới ngay.'];
  return (
    <Modal title={`Nhắn ${to.name}`} onClose={onClose}>
      <div className="row wrap">{quick.map((q) => <button key={q} className="chip" onClick={() => setT(q)}>{q}</button>)}</div>
      <textarea rows={3} value={t} onChange={(e) => setT(e.target.value)} autoFocus />
      <Btn onClick={async () => { await api(`/api/teacher/sessions/${id}/message`, { as: 't', body: { group_id: to.id, content: t } }); onClose(); }}>Gửi</Btn>
    </Modal>
  );
}

function LtiPanel({ id, lti }: { id: string; lti: any }) {
  return (
    <section className="card">
      <h3>🔗 OPEN-EDU / LTI</h3>
      <p>{lti.linked_students} HS nhận điểm ở nền tảng · đã gửi {lti.sent || 0} · đang chờ {lti.waiting || 0}</p>
      {lti.last_error && <p className="err-text">Lỗi gần nhất: {lti.last_error}</p>}
      <Btn kind="soft" onClick={async () => { const r = await api(`/api/teacher/sessions/${id}/lti/flush`, { as: 't', body: {} }); toast(r.skipped ? 'App chưa cấu hình LTI' : `Đã gửi ${r.sent}, lỗi ${r.failed}`); }}>📤 Gửi lại điểm</Btn>
      <p className="muted">Điểm từng em gửi về <b>Hồ sơ học sinh → Hoạt động ở ứng dụng khác</b>; câu trắc nghiệm có mã kĩ năng được tính vào mức thành thạo.</p>
    </section>
  );
}

function TvCode({ code, url, title, onClose }: { code: string; url: string; title: string; onClose: () => void }) {
  useEffect(() => { document.documentElement.requestFullscreen?.().catch(() => {}); return () => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); }; }, []);
  return (
    <div className="tv" onClick={onClose}>
      <p>{title}</p>
      <div className="tv-code">{code.split('').map((c, i) => <span key={i}>{c}</span>)}</div>
      <p>Mở <b>{url.replace(/^https?:\/\//, '').replace(/\/#.*/, '')}</b> → “Em là học sinh” → nhập mã</p>
      <small>(chạm để đóng)</small>
    </div>
  );
}
