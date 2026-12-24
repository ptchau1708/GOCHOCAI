import { useState } from 'react';
import { api } from '../api';
import { Btn, ErrorPage, Hoi, Loading, Modal, toast, useLoad } from '../ui';
import { TeacherShell } from './TeacherHome';

const GIOI = [['male', 'Nam'], ['female', 'Nữ']] as const;

export function ClassPage({ id }: { id: string }) {
  const { data, error, reload, setData } = useLoad(() => api(`/api/teacher/classes/${id}`, { as: 't' }), [id]);
  const [them, setThem] = useState(false);
  const [xoa, setXoa] = useState<any>(null);
  if (error && !data) return <ErrorPage text={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { class: c, students } = data, thieu = students.filter((s: any) => s.gender !== 'male' && s.gender !== 'female').length;
  // Đổi ngay trên màn hình rồi mới gửi: chọn cho cả lớp phải nhanh
  async function doi(s: any, gender: string) {
    const dat = (g: string) => setData((d: any) => d && { ...d, students: d.students.map((x: any) => (x.id === s.id ? { ...x, gender: g } : x)) });
    dat(gender);
    try { await api(`/api/teacher/students/${s.id}`, { as: 't', method: 'PATCH', body: { gender } }); } catch (e: any) { dat(s.gender); toast(e.message, 'err'); }
  }
  const layLai = async () => { const r = await api(`/api/teacher/classes/${id}/sync`, { as: 't', body: {} }); toast(r.synced ? `Đã lấy ${r.total} em (thêm mới ${r.added})` : r.reason, r.synced ? 'ok' : 'err'); await reload(); };
  return (
    <TeacherShell title={`Lớp ${String(c.name).replace(/^lớp\s+/i, '')}`} back="/gv">
      <div className="row between wrap nha-dau"><h2>{students.length} em trong lớp</h2><div className="row wrap">{c.lti_iss && <Btn kind="ghost" onClick={layLai}>🔄 Lấy lại từ OPEN-EDU</Btn>}{students.length > 0 && <Btn onClick={() => setThem(true)}>＋ Thêm học sinh</Btn>}</div></div>
      {c.lti_iss && <p className="muted">Danh sách lấy từ OPEN-EDU, các em dùng chung tài khoản.</p>}
      {!students.length && <section className="card nha-trong"><h3>Lớp chưa có học sinh</h3><ThemEm id={id} xong={reload} /></section>}
      {thieu > 0 && <p className="info">Còn {thieu} em chưa chọn nam hay nữ. App dùng thông tin này để chia nhóm cân bằng, không bắt buộc.</p>}
      {students.length > 0 && <ul className="lh-ds">{students.map((s: any) => <li key={s.id} className="card">
        <div className="grow"><b>{s.display_name}</b><small>{s.total_xp} điểm tích luỹ{s.from_lti ? ' · tài khoản OPEN-EDU' : ''}</small></div>
        <div className="row" role="group" aria-label={`${s.display_name} là nam hay nữ`}>{GIOI.map(([k, t]) => <button key={k} type="button" className={`chip ${s.gender === k ? 'on' : ''}`} aria-pressed={s.gender === k} onClick={() => doi(s, s.gender === k ? 'other' : k)}>{t}</button>)}
          <button type="button" className="link lh-xoa" aria-label={`Xoá ${s.display_name}`} onClick={() => setXoa(s)}>✕</button></div></li>)}</ul>}
      {them && <Modal title="Thêm học sinh" onClose={() => setThem(false)}><ThemEm id={id} xong={async () => { setThem(false); await reload(); }} /></Modal>}
      {xoa && <Hoi title={`Xoá ${xoa.display_name} khỏi lớp?`} nut="Xoá hẳn" khong="Giữ lại" nguyHiem onClose={() => setXoa(null)} onYes={async () => { await api(`/api/teacher/students/${xoa.id}`, { as: 't', method: 'DELETE' }); setXoa(null); toast('Đã xoá'); await reload(); }}>
        <p>Điểm của em trong GócHọc cũng bị xoá và không lấy lại được.</p></Hoi>}
    </TeacherShell>
  );
}

function ThemEm({ id, xong }: { id: string; xong: () => unknown }) {
  const [text, setText] = useState('');
  return <div className="lh-them">
    <label>Dán danh sách, mỗi dòng một em<textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Nguyễn Minh An, Nam\nTrần Thu Bình, Nữ'} /></label>
    <p className="muted">Chép thẳng cột họ tên và cột giới tính từ Excel (VnEdu) cũng được.</p>
    <Btn disabled={!text.trim()} onClick={async () => { const r = await api(`/api/teacher/classes/${id}/students`, { as: 't', body: { text } }); toast(`Đã thêm ${r.added} em`); setText(''); await xong(); }}>Thêm vào lớp</Btn>
  </div>;
}
