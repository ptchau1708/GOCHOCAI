import { useState } from 'react';
import { api, getToken } from '../api';
import { Btn, ErrorBox, Loading, go, useLoad } from '../ui';

const fmt = (n: unknown) => (Math.round(Number(n) * 10) / 10).toString().replace('.', ',');

export function Profile() {
  const [who, setWho] = useState<string | null>(null);
  const state = useLoad(() => api('/api/me/state', { as: 's' }), []);
  const { data, error } = useLoad(() => api(`/api/me/profile${who ? `?student_id=${who}` : ''}`, { as: 's' }), [who]);
  if (!getToken('s')) { go('/vao'); return null; }
  const g = state.data?.group;
  return (
    <div className="page kid">
      <button className="link" onClick={() => go('/hs')}>← Quay lại góc học</button>
      {g && state.data.kind === 'g' && (
        <div className="row wrap">{g.members.map((m: any) => <button key={m.id} className={`chip ${(who || g.active_student_id) === m.id ? 'on' : ''}`} onClick={() => setWho(m.id)}>{m.name}</button>)}</div>
      )}
      {error ? <ErrorBox text={error} /> : !data ? <Loading /> : <>
        <div className="card profile-head">
          <span className="big-emoji">🦉</span>
          <div><h2>{data.student.display_name}</h2><p>⭐ <b>{data.student.total_xp}</b> XP · 💬 hỏi bot {data.chats} lần · 👑 làm nhóm trưởng {data.leads} lần</p></div>
        </div>
        <h3>🏅 Huy hiệu</h3>
        <div className="row wrap">{data.badges.length ? data.badges.map((b: any) => <span key={b.name} className="badge-big">{b.icon}<small>{b.name}</small></span>) : <p className="muted">Học thêm để nhận huy hiệu nhé!</p>}</div>
        <h3>📚 Các phiên đã học</h3>
        {data.sessions.map((s: any) => (
          <div key={s.id} className="card">
            <b>{s.title}</b> <span className="muted">{s.subject}</span>
            <div className="progress"><div style={{ width: `${Number(s.max) ? (100 * Number(s.got)) / Number(s.max) : 0}%` }} /><span>{fmt(s.got)}/{fmt(s.max)} điểm</span></div>
            <small className="muted">👤 tự làm {fmt(s.individual)} · 👥 cả nhóm {fmt(s.group_equal)} · 👑 được gắn tên {fmt(s.tagged)}</small>
          </div>
        ))}
        {!data.sessions.length && <p className="muted">Chưa có điểm.</p>}
        <Btn kind="soft" onClick={() => go('/hs')}>Học tiếp</Btn>
      </>}
    </div>
  );
}
