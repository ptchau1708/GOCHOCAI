import { useState } from 'react';
import { api } from '../api';
import { Btn, ErrorBox, Loading, toast, useLoad } from '../ui';
import { TeacherShell } from './TeacherHome';

const G: Record<string, string> = { male: '👦 Nam', female: '👧 Nữ', other: '—' };

export function ClassPage({ id }: { id: string }) {
  const { data, error, reload } = useLoad(() => api(`/api/teacher/classes/${id}`, { as: 't' }), [id]);
  const [text, setText] = useState('');
  if (error) return <div className="page"><ErrorBox text={error} onRetry={reload} /></div>;
  if (!data) return <Loading />;
  const { class: c, students } = data;
  return (
    <TeacherShell title={`Lớp ${c.name}`} back="/gv">
      <div className="two-col">
        <section className="card">
          <h3>Danh sách ({students.length} HS)</h3>
          {c.lti_iss && <div className="info">
            Lớp của OPEN-EDU: danh sách HS lấy từ OPEN-EDU (dùng chung tài khoản). Thầy/cô chỉ cần chọn giới tính để chia nhóm cân bằng.
            <div><Btn kind="soft" onClick={async () => { const r = await api(`/api/teacher/classes/${id}/sync`, { as: 't', body: {} }); toast(r.synced ? `Đã lấy ${r.total} HS (thêm mới ${r.added})` : r.reason, r.synced ? 'ok' : 'err'); reload(); }}>🔄 Lấy lại danh sách từ OPEN-EDU</Btn></div>
          </div>}
          <table className="table">
            <thead><tr><th>Họ tên</th><th>Giới tính</th><th>XP</th><th></th></tr></thead>
            <tbody>{students.map((s: any) => (
              <tr key={s.id}>
                <td>{s.display_name} {s.from_lti && <span title="Tài khoản OPEN-EDU">🔗</span>}</td>
                <td><select value={s.gender} onChange={async (e) => { await api(`/api/teacher/students/${s.id}`, { as: 't', method: 'PATCH', body: { gender: e.target.value } }); reload(); }}>
                  {Object.entries(G).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                <td>{s.total_xp}</td>
                <td><button className="link danger" onClick={async () => {
                  if (!confirm(`Xoá ${s.display_name} khỏi lớp? Điểm của em trong GócHọc cũng bị xoá.`)) return;
                  await api(`/api/teacher/students/${s.id}`, { as: 't', method: 'DELETE' }); reload();
                }}>Xoá</button></td>
              </tr>))}</tbody>
          </table>
        </section>
        <section className="card">
          <h3>＋ Thêm học sinh</h3>
          <p className="muted">Dán danh sách, mỗi dòng một em: <code>Họ tên, Nam/Nữ</code>. Chép thẳng 2 cột từ Excel (VnEdu) cũng được.</p>
          <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Nguyễn Minh An, Nam\nTrần Thu Bình, Nữ'} />
          <Btn onClick={async () => { const r = await api(`/api/teacher/classes/${id}/students`, { as: 't', body: { text } }); toast(`Đã thêm ${r.added} em`); setText(''); reload(); }}>Thêm vào lớp</Btn>
        </section>
      </div>
    </TeacherShell>
  );
}
