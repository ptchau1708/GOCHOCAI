import { useState } from 'react';
import { api } from '../api';
import { Btn, ErrorBox, Loading, SCORING_LABEL, downloadCsv, useLoad } from '../ui';
import { TeacherShell } from './TeacherHome';
import { Grading } from './LiveClass';

const fmt = (n: number) => (Math.round(n * 100) / 100).toString().replace('.', ',');

export function Report({ id }: { id: string }) {
  const { data, error, reload } = useLoad(() => api(`/api/teacher/sessions/${id}/report`, { as: 't' }), [id]);
  const [grading, setGrading] = useState(false);
  if (error) return <div className="page"><ErrorBox text={error} onRetry={reload} /></div>;
  if (!data) return <Loading />;
  const { session, tasks, students, max } = data;
  const avg = students.length ? students.reduce((a: number, s: any) => a + s.total, 0) / students.length : 0;

  function exportCsv() {
    const head = ['STT', 'Họ tên', 'Nhóm', 'Vai trò', ...tasks.map((t: any) => `${t.station_name} - ${t.title} (/${t.points})`), `Tổng (/${max})`, 'Thang 10', 'Điểm cá nhân', 'Điểm cả nhóm', 'Điểm được gắn tên', 'Số lần hỏi bot'];
    const rows = students.map((s: any, i: number) => [i + 1, s.display_name, s.group_name || '', s.role === 'leader' ? 'Nhóm trưởng' : s.role === 'secretary' ? 'Thư kí' : '',
      ...tasks.map((t: any) => (s.scores[t.id] ? fmt(s.scores[t.id].score) : '')), fmt(s.total), max ? fmt((10 * s.total) / max) : '', fmt(s.individual), fmt(s.group_equal), fmt(s.tagged), s.chats]);
    downloadCsv(`GocHoc_${session.title.replace(/[^\p{L}\p{N}]+/gu, '_')}.csv`, [head, ...rows]);
  }

  return (
    <TeacherShell title={`Báo cáo — ${session.title}`} back="/gv" right={<Btn onClick={exportCsv}>⬇️ Xuất Excel (CSV)</Btn>}>
      {data.pending_grading > 0 && (
        <div className="card row between"><span>Còn <b>{data.pending_grading}</b> bài chờ chấm, chưa tính vào điểm dưới đây.</span><Btn onClick={() => setGrading(true)}>✍️ Chấm bài</Btn></div>
      )}
      {grading && <Grading id={id} onClose={() => { setGrading(false); void reload(); }} />}
      <section className="row wrap stats">
        <div className="card stat"><b>{students.length}</b><span>học sinh</span></div>
        <div className="card stat"><b>{fmt(avg)}/{max}</b><span>điểm trung bình</span></div>
        <div className="card stat"><b>{students.filter((s: any) => s.total === 0).length}</b><span>em chưa có điểm</span></div>
        <div className="card stat"><b>{students.filter((s: any) => s.lti).length}</b><span>em nhận điểm ở OPEN-EDU</span></div>
      </section>
      <section className="card scroll-x">
        <table className="table report">
          <thead>
            <tr><th>Họ tên</th><th>Nhóm</th>{tasks.map((t: any) => <th key={t.id} title={`${t.station_name} — ${SCORING_LABEL[t.scoring_mode].name}`}>{SCORING_LABEL[t.scoring_mode].icon} {t.title}<br /><small>/{t.points}</small></th>)}<th>Tổng</th><th>👤</th><th>👥</th><th>👑</th><th>💬</th></tr>
          </thead>
          <tbody>
            {students.map((s: any) => (
              <tr key={s.id}>
                <td>{s.role === 'leader' ? '👑 ' : ''}{s.display_name}{s.lti ? ' 🔗' : ''}</td>
                <td>{s.group_name || '—'}</td>
                {tasks.map((t: any) => <td key={t.id} className={s.scores[t.id] ? '' : 'muted'}>{s.scores[t.id] ? fmt(s.scores[t.id].score) : '·'}</td>)}
                <td><b>{fmt(s.total)}</b></td><td>{fmt(s.individual)}</td><td>{fmt(s.group_equal)}</td><td>{fmt(s.tagged)}</td><td>{s.chats}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">👤 điểm tự làm · 👥 điểm cả nhóm cùng nhận · 👑 điểm do nhóm trưởng gắn tên · 💬 số lần hỏi bot · 🔗 em có tài khoản nhận điểm ở OPEN-EDU. File CSV mở bằng Excel, chép cột sang mẫu VnEdu khi cần.</p>
      </section>
    </TeacherShell>
  );
}
