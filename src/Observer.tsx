import { useState } from 'react';
import { api, getToken, setToken } from './api';
import { Btn, Countdown, Loading, go, useLoad } from './ui';

// GV dự giờ: chỉ xem, không điều khiển
export function Observer() {
  const [has, setHas] = useState(!!getToken('o'));
  const [code, setCode] = useState('');
  if (!has) {
    return (
      <div className="center-page">
        <div className="card narrow">
          <button className="link" onClick={() => go('/')}>← Trang đầu</button>
          <h2>👀 Dự giờ</h2>
          <p className="muted">Nhập mã dự giờ 6 số do thầy/cô dạy cung cấp. Thầy/cô chỉ xem, không thay đổi được gì.</p>
          <input className="code-input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <Btn kind="big" disabled={code.length !== 6} onClick={async () => { const r = await api('/api/observe', { body: { code } }); setToken('o', r.token); setHas(true); }}>Vào xem</Btn>
        </div>
      </div>
    );
  }
  return <ObserverLive onExit={() => { setToken('o', null); setHas(false); }} />;
}

function ObserverLive({ onExit }: { onExit: () => void }) {
  const { data, error } = useLoad(() => api('/api/observe/live', { as: 'o' }), [], 5000);
  if (error && !data) return <div className="center-page"><div className="card narrow"><p>{error}</p><Btn onClick={onExit}>Nhập mã khác</Btn></div></div>;
  if (!data) return <Loading />;
  const s = data.session;
  return (
    <div className="shell">
      <header className="topbar"><span className="logo">👀</span><h1>{s.title}</h1><div className="spacer" />
        {s.status === 'running' && <Countdown endsAt={s.ends_at} serverNow={s.server_now} />}<button className="link" onClick={onExit}>Thoát</button></header>
      <main className="page">
        <p className="info">Chế độ dự giờ — chỉ xem. Vòng {s.round + 1} · {data.groups.length} nhóm · {s.device_mode === 'shared' ? 'nhóm dùng chung máy' : 'mỗi em 1 máy'}</p>
        <div className="grid">
          {data.groups.map((g: any) => {
            const st = data.stations.find((x: any) => x.id === g.station_id);
            return (
              <div key={g.id} className={`card group-card ${g.help ? 'help' : ''}`}>
                <h3>{g.emoji} {g.name}</h3>
                <p className="station-pill">{g.finished_all ? '🎉 Đã đi hết các góc' : st ? `${st.emoji} ${st.name}` : '—'}</p>
                <div className="progress"><div style={{ width: `${g.progress.total ? (100 * g.progress.done) / g.progress.total : 0}%` }} /><span>{g.progress.done}/{g.progress.total}</span></div>
                <ul className="members">{g.members.map((m: any) => <li key={m.id} className={m.id === g.active_student_id ? 'active' : ''}>{m.role === 'leader' ? '👑 ' : ''}{m.name} · {m.score}đ</li>)}</ul>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
