import { useEffect, useState } from 'react';
import { Btn } from '../ui';
import { GocHoc } from '../student/GocHoc';
import { LamBai } from '../student/LamBai';
import { trangThai, viecTiep } from '../student/viec';
import { chamThu, noiDungHs } from './baiDay';

const EM = 'em', NHOM = { id: 'thu', name: 'Nhóm Hổ', emoji: '🐯', members: [{ id: EM, name: 'An', role: 'leader' }, { id: 'b', name: 'Bình', role: 'member' }, { id: 'c', name: 'Chi', role: 'member' }] };

/** Thầy cô làm thử bài đang soạn, bằng đúng màn hình của học sinh. Chấm ngay trên máy, không gửi và không lưu gì. */
export function XemThu({ d, gocDau, onHoi, onClose }: { d: any; gocDau: number; onHoi: (goc: any) => void; onClose: () => void }) {
  const [at, setAt] = useState(gocDau), [viecId, setViec] = useState<string | null>(null), [nop, setNop] = useState<Record<string, any>>({});
  const goc = d.stations[at], cuoi = at >= d.stations.length - 1;
  useEffect(() => { window.scrollTo(0, 0); }, [at, viecId]);
  const viec = goc.tasks.map((t: any, i: number) => { const x = nop[t._k]; return {
    id: t._k, title: t.title || `Nhiệm vụ ${i + 1}`, type: t.type, points: +t.points || 0, scoring_mode: t.scoring_mode, content: noiDungHs(t), goc: t,
    results: x?.status === 'graded' ? { [EM]: { score: x.score, max: +t.points || 0 } } : {}, submissions: x ? [{ for: [EM], status: x.status, score: x.score, feedback: null }] : [] }; });
  const ds = viec.map((t: any) => ({ t, tt: trangThai(t, EM) })), dang = viec.find((t: any) => t.id === viecId);
  const tiep: any = viecTiep(ds.filter((x: any) => x.t.id !== viecId));
  const bang = <div className="hs-khung"><div className="xt-bang"><span>👀 Thầy cô đang xem thử. Không có gì được lưu.</span><button type="button" onClick={onClose}>Thoát xem thử</button></div></div>;

  if (dang) return <div className="play"><LamBai key={dang.id} ses="xem-thu" task={dang} group={NHOM} meId={EM} shared={d.device_mode === 'shared'} thu={bang} tiep={tiep} banKe={null}
    nopThu={(a) => { const r = chamThu(dang.goc, a); setNop((x) => ({ ...x, [dang.id]: r })); return r; }}
    onClose={() => setViec(null)} onDone={() => {}} onGiao={(_, t) => setViec(t || null)} onHoi={() => onHoi(goc)} /></div>;
  return (
    <div className="play"><div className="hs-man">
      <header className="hs-dau"><div className="hs-khung row"><div className="hs-toi"><span className="hs-mat">{NHOM.emoji}</span><span><b>An đang làm</b><small>{NHOM.name}</small></span></div></div>{bang}</header>
      <main className="hs-khung hs-than"><GocHoc goc={{ ...goc, nth: at + 1 }} soGoc={d.stations.length} ds={ds} tiep={tiep} meId={EM} onMo={setViec} />
        {!tiep && ds.length > 0 && <p className="hs-bao">🎉 An làm xong hết việc ở góc này rồi!</p>}</main>
      <footer className="hs-cuoi"><div className="hs-khung hs-cot">
        {tiep && <button type="button" className="btn hs-chinh" onClick={() => setViec(tiep.id)}>{ds.some((x: any) => x.tt !== 'chua') ? 'Làm tiếp' : 'Bắt đầu làm'}</button>}
        <div className="row">{at > 0 && <button type="button" className="btn hs-phu grow" onClick={() => setAt(at - 1)}>← Góc trước</button>}
          {cuoi ? <Btn className={tiep ? 'hs-phu grow' : 'hs-chinh'} onClick={onClose}>Thoát xem thử</Btn> : <button type="button" className={`btn grow ${tiep ? 'hs-phu' : 'hs-chinh'}`} onClick={() => setAt(at + 1)}>Sang góc tiếp →</button>}</div>
      </div></footer>
    </div></div>
  );
}
