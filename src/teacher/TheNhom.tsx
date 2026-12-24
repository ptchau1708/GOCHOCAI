import type { ReactNode } from 'react';

/** Thẻ một nhóm, dùng chung cho thầy cô đang dạy và thầy cô dự giờ. */
export function TheNhom({ g, tram, shared, goi, nut }: { g: any; tram: any; shared: boolean; goi?: ReactNode; nut: ReactNode }) {
  const cam = shared && g.members.find((m: any) => m.id === g.active_student_id);
  return (
    <section className={`card lop-nhom ${g.help ? 'can' : ''}`} aria-label={g.name}>
      {g.help && goi}
      <header><span className="lop-mat" aria-hidden>{g.emoji}</span><div className="grow"><h3>{g.name}</h3><small>{g.finished_all ? '🎉 Đã đi hết các góc' : tram ? `${tram.emoji} ${tram.name}` : ''}</small></div></header>
      {!g.finished_all && g.progress.total > 0 && <div className="lop-viec"><span className="lop-cham" aria-hidden>{Array.from({ length: g.progress.total }, (_, i) => <i key={i} className={i < g.progress.done ? 'on' : ''} />)}</span>{g.progress.done >= g.progress.total ? <b>Xong hết việc</b> : <span>Xong {g.progress.done}/{g.progress.total} việc</span>}</div>}
      <p className="lop-ds">{g.members.map((m: any) => m.name.split(' ').pop()).join(', ')}</p>
      {shared && g.active_student_id && <p className="lop-cam">📱 {cam ? `${cam.name} đang cầm máy` : 'Nhóm đang chọn bạn cầm máy'}</p>}
      {shared && !g.active_student_id && <p className="lop-cam">⚠️ Nhóm chưa vào máy</p>}
      {nut}
    </section>);
}
export const dau = (role: string) => (role === 'leader' ? '👑 ' : role === 'secretary' ? '📝 ' : '');
