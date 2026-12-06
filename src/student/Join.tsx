import { useEffect, useState } from 'react';
import { api, deviceId, setToken } from '../api';
import { Btn, go, toast } from '../ui';

export function Join({ initialCode }: { initialCode?: string }) {
  const [code, setCode] = useState(initialCode && /^\d{4}$/.test(initialCode) ? initialCode : '');
  const [info, setInfo] = useState<any>(null);
  const [group, setGroup] = useState<any>(null);

  async function look(c = code) {
    const r = await api('/api/join', { body: { code: c } });
    setInfo(r);
    if (group) setGroup(r.groups.find((g: any) => g.id === group.id) || null);
  }
  useEffect(() => { if (code.length === 4 && initialCode) look().catch((e) => toast(e.message, 'err')); }, []);
  // chờ thầy/cô chia nhóm
  useEffect(() => {
    if (!info || info.groups.length) return;
    const t = setInterval(() => { look().catch(() => {}); }, 4000);
    return () => clearInterval(t);
  }, [info]);

  async function enter(studentId?: string) {
    const r = await api('/api/join/enter', { body: { code, group_id: group.id, student_id: studentId, device_id: deviceId() } });
    setToken('s', r.token);
    go('/hs');
  }

  if (!info) {
    return (
      <div className="center-page kid">
        <div className="card narrow">
          <button className="link" onClick={() => go('/')}>← Trang đầu</button>
          <h2>🎒 Nhập mã phiên</h2>
          <p className="muted">Mã 4 số trên bảng của thầy/cô</p>
          <input className="code-input" inputMode="numeric" pattern="\d*" maxLength={4} autoFocus value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 4))} onKeyDown={(e) => { if (e.key === 'Enter' && code.length === 4) look().catch((er) => toast(er.message, 'err')); }} />
          <div className="keypad">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, '✓'].map((k) => (
              <button key={String(k)} className={`key ${k === '✓' ? 'ok' : ''}`} disabled={k === '✓' && code.length !== 4}
                onClick={() => {
                  if (k === '⌫') setCode(code.slice(0, -1));
                  else if (k === '✓') look().catch((e) => toast(e.message, 'err'));
                  else if (code.length < 4) setCode(code + k);
                }}>{k}</button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const shared = info.session.device_mode === 'shared';
  return (
    <div className="page kid">
      <button className="link" onClick={() => { setInfo(null); setGroup(null); }}>← Nhập mã khác</button>
      <h2>{info.session.title}</h2>
      {!info.groups.length && <div className="card waiting"><span className="bounce">🦉</span> Thầy/cô đang chia nhóm… Em chờ một chút nhé!</div>}
      {!group && info.groups.length > 0 && <>
        <h3>{shared ? 'Nhóm em là nhóm nào?' : 'Em ở nhóm nào?'}</h3>
        <div className="grid">
          {info.groups.map((g: any) => (
            <button key={g.id} className="card group-pick" onClick={() => setGroup(g)}>
              <span className="big-emoji">{g.emoji}</span><b>{g.name}</b><small>{g.members.map((m: any) => m.name.split(' ').pop()).join(', ')}</small>
            </button>
          ))}
        </div>
      </>}
      {group && <>
        <h3>{group.emoji} {group.name} — {shared ? 'Bạn nào cầm máy trước?' : 'Em là ai?'}</h3>
        <div className="grid small">
          {group.members.map((m: any) => (
            <Btn key={m.id} kind="big" className="name-btn" onClick={() => enter(m.id)}>{m.name}</Btn>
          ))}
        </div>
        <button className="link" onClick={() => setGroup(null)}>← Chọn nhóm khác</button>
      </>}
    </div>
  );
}
