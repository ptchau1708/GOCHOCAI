import { useEffect, useRef, useState } from 'react';
import { api, getToken } from '../api';
import { Btn, Loading, go, useLoad } from '../ui';
import { BaoTin } from '../Home';
import { ten } from './LamBai';
import { soDep } from './viec';

type Muc = { id: string; icon: string; name: string; how: string; now: number; need: number; unit: string };
/** Huy hiệu gần đạt nhất, để em có một mục tiêu nhỏ trước mắt. */
export const sapDat = (ds: Muc[]) => ds.filter((b) => b.now < b.need).sort((a, b) => b.now / b.need - a.now / a.need)[0] || null;

export function Profile() {
  const [who, setWho] = useState<string | null>(null);
  const coMa = !!getToken('s');
  useEffect(() => { if (!coMa) go('/vao'); }, [coMa]);
  const st = useLoad(() => api('/api/me/state', { as: 's' }), []);
  const g = st.data?.kind === 'g' ? st.data.group : null, ai = who || g?.active_student_id || (g ? null : st.data?.me?.id) || null;
  // Giữ theo từng bạn: bấm nhanh qua nhiều bạn, câu trả lời về lệch thứ tự vẫn đúng người
  const kho = useRef<Record<string, any>>({});
  const { error, reload } = useLoad(async () => { if (ai) kho.current[ai] = await api(`/api/me/profile?student_id=${ai}`, { as: 's' }); return Date.now(); }, [ai]);
  const data = ai ? kho.current[ai] : null;
  if (!coMa) return null;
  const hong = st.error && !st.data ? st.error : error;
  if (hong) return <BaoTin hinh="🦉" text={hong}><Btn className="hs-chinh" onClick={async () => { await st.reload(); await reload(); }}>Thử lại</Btn><button type="button" className="btn hs-phu" onClick={() => go('/hs')}>Quay lại</button></BaoTin>;
  if (!st.data) return <Loading />;
  const het = st.data.session.status === 'ended';
  return (
    <div className="play"><div className="hs-man">
      <header className="hs-dau"><div className="hs-khung row">
        <button type="button" className="hs-tron" onClick={() => go('/hs')} aria-label="Quay lại">←</button><b className="grow hs-tua">Thành tích của em</b>
      </div></header>
      <main className="hs-khung hs-than">
        {g && g.members.length > 1 && <div className="row wrap" role="group" aria-label="Xem của bạn nào">{g.members.map((m: any) => <button key={m.id} type="button" aria-pressed={ai === m.id} className={`chip ${ai === m.id ? 'on' : ''}`} onClick={() => setWho(m.id)}>{ten(m.name)}</button>)}</div>}
        {!ai ? <div className="hs-khen"><div className="hs-cu" aria-hidden>🏅</div><h1>Em chọn tên mình ở trên nhé</h1></div>
          : !data ? <Loading /> : <ThanhTich key={ai} d={data} />}
      </main>
      <footer className="hs-cuoi"><div className="hs-khung">
        <button type="button" className="btn hs-chinh" onClick={() => go(het ? '/vao' : '/hs')}>{het ? 'Vào buổi học khác' : 'Học tiếp'}</button>
      </div></footer>
    </div></div>
  );
}

function ThanhTich({ d }: { d: any }) {
  const ds: Muc[] = d.goals, co = ds.filter((b) => b.now >= b.need), chua = ds.filter((b) => b.now < b.need), sap = sapDat(ds);
  return <>
    <div className="hs-the hs-toancanh"><span className="hs-cu" aria-hidden>🦉</span><div><h1>{d.student.display_name}</h1><p>Em đã có <b>{d.student.total_xp}</b> điểm và <b>{co.length}</b> huy hiệu.</p></div></div>
    {sap && <div className="hs-the"><p>Sắp tới: <b>{sap.icon} {sap.name}</b></p>
      <div className="hs-tien" role="progressbar" aria-valuemin={0} aria-valuemax={sap.need} aria-valuenow={sap.now} aria-label={sap.name}><i style={{ width: `${(100 * sap.now) / sap.need}%` }} /></div>
      <p>{sap.how}. Còn {sap.need - sap.now} {sap.unit} nữa thôi!</p></div>}
    <h2>Huy hiệu của em</h2>
    {!co.length && <p>Em làm xong một việc là có huy hiệu đầu tiên đấy!</p>}
    <div className="hs-huy">
      {co.map((b) => <div key={b.id} className="co"><span aria-hidden>{b.icon}</span><b>{b.name}</b></div>)}
      {chua.map((b) => <div key={b.id}><span aria-hidden>{b.icon}</span><b>{b.name}</b><small>{b.how}</small></div>)}
    </div>
    {d.sessions.length > 0 && <><h2>Các buổi đã học</h2>
      {d.sessions.map((s: any) => <div key={s.id} className="hs-the">
        <p><b>{s.title}</b>{s.subject && <> · {s.subject}</>}</p>
        <div className="hs-tien" aria-hidden><i style={{ width: `${Number(s.max) ? Math.min(100, (100 * Number(s.got)) / Number(s.max)) : 0}%` }} /></div>
        <p>Em được <b>{soDep(s.got)}</b> trong {soDep(s.max)} điểm</p>
        <small>{[['Em tự làm', s.individual], ['Cả nhóm cùng làm', s.group_equal], ['Nhóm trưởng nộp', s.tagged]].filter(([, v]) => Number(v) > 0).map(([t, v]) => `${t}: ${soDep(v)}`).join(' · ')}</small>
      </div>)}</>}
  </>;
}
