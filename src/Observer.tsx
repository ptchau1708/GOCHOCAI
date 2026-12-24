import { useState } from 'react';
import { api, getToken, setToken } from './api';
import { Btn, Countdown, Loading, Modal, go, useLoad } from './ui';
import { TheNhom, dau } from './teacher/TheNhom';
import { choBaoLau, xepNhom } from './teacher/lop';
import { soVn } from './teacher/baoCao';

// Thầy cô dự giờ: chỉ xem, không điều khiển
export function Observer() {
  const [has, setHas] = useState(!!getToken('o'));
  const [code, setCode] = useState('');
  if (has) return <ObserverLive onExit={() => { setToken('o', null); setHas(false); }} />;
  const vao = async () => { const r = await api('/api/observe', { body: { code } }); setToken('o', r.token); setHas(true); };
  return (
    <div className="lop"><div className="center-page">
      <form className="card narrow cua" onSubmit={(e) => e.preventDefault()}>
        <button type="button" className="link" onClick={() => go('/')}>← Trang đầu</button>
        <h1>👀 Dự giờ</h1>
        <label>Mã dự giờ, gồm 6 số<input className="code-input" autoFocus inputMode="numeric" autoComplete="off" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></label>
        <Btn type="submit" kind="big" disabled={code.length !== 6} onClick={vao}>Vào xem lớp học</Btn>
        <p className="muted">Thầy cô đang dạy bấm “Việc khác” ở màn hình lớp học là thấy mã này. Người dự giờ chỉ xem, không thay đổi được gì.</p>
      </form>
    </div></div>
  );
}

const TT: Record<string, [string, string]> = {
  draft: ['🚪 Lớp chưa mở', 'Màn hình tự cập nhật khi thầy cô mở lớp.'], lobby: ['🚪 Lớp đang chuẩn bị', 'Các em đang vào lớp. Màn hình tự cập nhật khi bắt đầu học.'], ended: ['🏁 Buổi học đã kết thúc', 'Cảm ơn thầy cô đã đến dự giờ.'],
};
function ObserverLive({ onExit }: { onExit: () => void }) {
  const { data, error, reload } = useLoad(() => api('/api/observe/live', { as: 'o' }), [], 5000);
  const [mo, setMo] = useState<string | null>(null);
  if (error && !data) return <div className="lop"><div className="center-page"><div className="card narrow cua"><h1>Chưa xem được lớp</h1><p>{error}</p><Btn kind="big" onClick={reload}>Thử lại</Btn><Btn kind="ghost" onClick={onExit}>Nhập mã khác</Btn></div></div></div>;
  if (!data) return <Loading />;
  const s = data.session, shared = s.device_mode === 'shared', dangHoc = s.status === 'running', nhom = data.groups.find((g: any) => g.id === mo);
  const het = dangHoc && data.groups.length > 0 && data.groups.every((g: any) => g.finished_all), goi = data.groups.filter((g: any) => g.help).length;
  return (
    <div className="shell lop">
      <header className="topbar"><span className="logo" aria-hidden>👀</span><h1>{s.title}</h1><div className="spacer" />
        {dangHoc && !het && <Countdown endsAt={s.ends_at} serverNow={s.server_now} />}<button type="button" className="link nha-thoat" onClick={onExit}>Thoát</button></header>
      <main className="page">
        {error && <p className="info lop-mang">📡 Chưa cập nhật được ({error}) App đang thử lại.</p>}
        <section className="card"><h2>{!dangHoc ? TT[s.status]?.[0] : het ? '🎉 Cả lớp đã đi hết các góc' : `Lượt ${Math.min(s.round + 1, data.stations.length)} trong ${data.stations.length}`}</h2>
          <p>{!dangHoc ? TT[s.status]?.[1] : `${[s.subject, s.class_name && `Lớp ${String(s.class_name).replace(/^lớp\s+/i, '')}`].filter(Boolean).join(' · ')}${goi ? ` · ${goi} nhóm đang cần giúp` : ''}`}</p></section>
        {dangHoc && <div className="lop-luoi">{xepNhom(data.groups).map((g: any) => <TheNhom key={g.id} g={g} tram={data.stations.find((x: any) => x.id === g.station_id)} shared={shared}
          goi={<div className="lop-goi"><b>🙋 Cần giúp, {choBaoLau(g.help_at, s.server_now)}</b></div>} nut={<Btn kind="ghost" onClick={() => setMo(g.id)}>Xem nhóm</Btn>} />)}</div>}
        {nhom && <Modal title={`${nhom.emoji} ${nhom.name}`} onClose={() => setMo(null)}><ul className="dg-ds">{nhom.members.map((m: any) => <li key={m.id}><span className="grow">{dau(m.role)}{m.name}{shared && m.id === nhom.active_student_id && <small> 📱 đang cầm máy</small>}</span><b>{soVn(m.score)} điểm</b></li>)}</ul></Modal>}
      </main>
    </div>
  );
}
