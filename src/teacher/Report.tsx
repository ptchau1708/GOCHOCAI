import { useState } from 'react';
import { api } from '../api';
import { Btn, ErrorPage, Loading, Modal, downloadFile, go, useLoad } from '../ui';
import { taoXlsx } from '../excel/xlsx';
import { VAI, pa, trangKetQua } from '../excel/ketQua';
import { TeacherShell } from './TeacherHome';
import { Grading } from './ChamBai';
import { AnhBai } from './AnhBai';
import { cauKho, cotGoc, soVn, soViecXong, tomTatLop, viecCuaEm, type Viec } from './baoCao';

const GON = 3;
/** Kết quả buổi học: việc cần làm trước, rồi cả lớp, câu nên dạy lại, từng em. Bảng đầy đủ để sau một nút. */
export function Report({ id }: { id: string }) {
  const { data: d, error, reload } = useLoad(() => api(`/api/teacher/sessions/${id}/report/details`, { as: 't' }), [id]);
  const [grading, setGrading] = useState(false);
  const [bang, setBang] = useState(false);
  const [het, setHet] = useState(false);
  const [em, setEm] = useState<string | null>(null);
  if (error && !d) return <ErrorPage text={error} onRetry={reload} />;
  if (!d) return <Loading />;
  const { session, tasks, students, max } = d, lop = tomTatLop(d), kho = cauKho(d), chon = students.find((s: any) => s.id === em);

  async function taiExcel() {
    const moi = await api(`/api/teacher/sessions/${id}/report/details`, { as: 't' });
    const tep = await taoXlsx(trangKetQua(moi));
    downloadFile(`GocHoc_${moi.session.title.replace(/[^\p{L}\p{N}]+/gu, '_')}.xlsx`, new Blob([tep as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }

  return (
    <TeacherShell title={session.title} back={session.status === 'ended' ? '/gv' : `/gv/phien/${id}/lop-hoc`}>
      {d.pending_grading > 0 && <section className="card nha-dang"><div className="grow"><h2>Còn {d.pending_grading} bài chờ chấm</h2><p>Các bài này chưa tính vào điểm bên dưới.</p></div><Btn onClick={() => setGrading(true)}>✍️ Chấm bài</Btn></section>}
      {grading && <Grading id={id} onClose={() => { setGrading(false); void reload(); }} />}

      <section className="card kq-lop">
        <h2>Kết quả cả lớp</h2>
        {!students.length ? <p>Bài này chưa có học sinh.</p> : !lop.co.length ? <p>Chưa có em nào nộp bài.</p> : <>
          <div className="kq-so">
            <div><b>{lop.co.length}/{students.length}</b><span>em đã nộp bài</span></div>
            <div><b>{soVn(lop.tb!)}/{max}</b><span>điểm trung bình các em có nộp</span></div>
            {lop.noi > 0 && <div><b>{lop.noi}</b><span>em nhận điểm ở OPEN-EDU</span></div>}
          </div>
          {lop.vang.length > 0 && <p><b>Chưa nộp bài:</b> {lop.vang.map((s: any) => s.display_name).join(', ')}.</p>}
        </>}
        {lop.co.length > 0 && <div className="row wrap"><Btn kind={d.pending_grading > 0 ? 'soft' : 'primary'} onClick={taiExcel}>⬇️ Tải Excel</Btn><Btn kind="soft" onClick={() => go(`/gv/phien/${id}/pdf`)}>📄 Tải PDF</Btn></div>}
      </section>

      {kho.length > 0 && <section className="card kq-kho">
        <h2>Câu nhiều em làm sai</h2><p>Chưa tới một nửa số bài làm đúng. Thầy cô có thể dạy lại những câu này.</p>
        <ul>{(het ? kho : kho.slice(0, GON)).map((c, i) => <li key={i}><p><b>{c.q.q}</b></p><p>Đáp án đúng: {pa(c.q, c.q.answer)}</p>
          <div className="kq-ti"><span className="kq-thanh" aria-hidden><i style={{ width: `${(100 * c.dung) / c.luot}%` }} /></span><b>{c.dung} trong {c.luot} bài đúng</b></div><small>{c.goc}, {c.nhiemVu}, câu {c.cau}</small></li>)}</ul>
        {!het && kho.length > GON && <Btn kind="ghost" onClick={() => setHet(true)}>Xem thêm {kho.length - GON} câu</Btn>}
      </section>}

      {students.length > 0 && tasks.length > 0 && <section className="kq-em">
        <div className="row between wrap nha-dau"><h2>Điểm từng em</h2><div className="row" role="group" aria-label="Cách xem">
          <button type="button" className={`chip ${bang ? '' : 'on'}`} aria-pressed={!bang} onClick={() => setBang(false)}>Danh sách</button>
          <button type="button" className={`chip ${bang ? 'on' : ''}`} aria-pressed={bang} onClick={() => setBang(true)}>Bảng đầy đủ</button></div></div>
        {bang ? <BangDiem d={d} moEm={setEm} /> : <div className="kq-ds">{students.map((s: any) => { const n = soViecXong(d, s);
          return <button key={s.id} type="button" className="card" onClick={() => setEm(s.id)}><span className="grow"><b>{s.display_name}</b><small>{s.group_name ? `${s.group_name} · ` : ''}{n ? `làm ${n}/${tasks.length} việc` : 'chưa nộp bài'}</small></span><strong>{n ? soVn(s.total) : '–'}<small>/{max}</small></strong></button>; })}</div>}
      </section>}
      {chon && <MotEm d={d} s={chon} onClose={() => setEm(null)} onPdf={() => go(`/gv/phien/${id}/pdf/${chon.id}`)} />}
    </TeacherShell>
  );
}

function BangDiem({ d, moEm }: { d: any; moEm: (id: string) => void }) {
  return <div className="card kq-cuon" tabIndex={0} aria-label="Bảng điểm, cuộn ngang để xem hết"><table className="table kq-bang">
    <thead><tr><th rowSpan={2}>Họ tên</th><th rowSpan={2}>Tổng<small>/{d.max}</small></th>{cotGoc(d.tasks).map((g) => <th key={g.id} colSpan={g.n} className="goc">{g.ten}</th>)}<th colSpan={3} className="goc">Điểm có từ</th><th rowSpan={2} className="goc">Lần hỏi Cú</th></tr>
      <tr>{d.tasks.map((t: any, i: number) => <th key={t.id} className={i === 0 || d.tasks[i - 1].station_id !== t.station_id ? 'goc' : ''}>{t.title}<small>/{t.points}</small></th>)}<th className="goc">Tự làm</th><th>Cả nhóm</th><th>Nhóm trưởng ghi tên</th></tr></thead>
    <tbody>{d.students.map((s: any) => <tr key={s.id}><th scope="row"><button type="button" className="link" onClick={() => moEm(s.id)}>{s.display_name}</button><small>{[s.group_name, VAI[s.role]].filter(Boolean).join(', ')}</small></th><td><b>{soVn(s.total)}</b></td>
      {d.tasks.map((t: any, i: number) => <td key={t.id} className={i === 0 || d.tasks[i - 1].station_id !== t.station_id ? 'goc' : ''}>{s.scores[t.id] ? soVn(s.scores[t.id].score) : ''}</td>)}
      <td className="goc">{soVn(s.individual)}</td><td>{soVn(s.group_equal)}</td><td>{soVn(s.tagged)}</td><td className="goc">{s.chats}</td></tr>)}</tbody></table></div>;
}

function MotEm({ d, s, onClose, onPdf }: { d: any; s: any; onClose: () => void; onPdf: () => void }) {
  return <Modal title={s.display_name} onClose={onClose} wide>
    <p>{[s.group_name, VAI[s.role]].filter(Boolean).join(', ') || 'Chưa có nhóm'} · Tổng <b>{soVn(s.total)}/{d.max} điểm</b>{s.lti ? ' · nhận điểm ở OPEN-EDU' : ''}</p>
    {viecCuaEm(d, s).map((g) => <section key={g.id} className="kq-goc"><h4>{g.ten}</h4>{g.viec.every((v) => v.tt === 'chua') ? <p className="muted">Em chưa làm việc nào ở góc này.</p> : g.viec.map((v) => <MotViec key={v.t.id} v={v} />)}</section>)}
    <Btn kind="soft" onClick={onPdf}>📄 Tải phiếu PDF của em</Btn>
  </Modal>;
}
function MotViec({ v }: { v: Viec }) {
  const { t, b } = v, a = b?.answer || {}, buoc: string[] = t.content?.steps || [];
  return <article className={`kq-viec ${v.tt}`}>
    <header><span className="grow">{t.title}</span><b>{v.tt === 'xong' ? `${soVn(v.diem!)}/${t.points}` : v.tt === 'cho' ? 'Chờ chấm' : 'Chưa làm'}</b></header>
    {v.sai.length > 0 && <ul>{v.sai.map((x) => <li key={x.cau}>Câu {x.cau}. {x.q.q}<small>{x.chon === null ? 'Em bỏ trống' : `Em chọn ${pa(x.q, x.chon)}`}. Đáp án đúng: {pa(x.q, x.q.answer)}</small></li>)}</ul>}
    {b && t.type === 'quiz' && !v.sai.length && <small>Em làm đúng hết.</small>}
    {b && t.type === 'practice' && <small>Đã làm {buoc.filter((_, i) => a.checked?.[i]).length}/{buoc.length} bước</small>}
    {a.text && <blockquote>{a.text}</blockquote>}
    {b?.has_image && <AnhBai id={b.id} />}
    {a.image_deleted && <small>Ảnh đã xoá khi dọn dữ liệu cũ.</small>}
    {a.note && <p>Lời của em: {a.note}</p>}
    {b?.status === 'graded' && b.feedback && <p>Nhận xét: {b.feedback}</p>}
  </article>;
}
