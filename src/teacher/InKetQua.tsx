import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { Btn, ErrorBox, Loading, toast, useLoad } from '../ui';
import { TeacherShell } from './TeacherHome';
import { VAI, pa, thongKeCau, tron } from '../excel/ketQua';

// Trang xem trước để lưu PDF. Dùng chức năng in của trình duyệt: đúng chữ tiếng Việt, chạy được trên iPad, không thêm thư viện.
const so = (n: number) => String(tron(n)).replace('.', ',');
const gio = (t: string) => new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

/** Bài đưa vào phiếu: bài được tính điểm; chưa có điểm thì lấy bài nộp sau cùng. */
export function baiCuaEm(d: any, s: any, t: any) {
  const cua = d.submissions.filter((b: any) => b.task_id === t.id && b.submitted_for.includes(s.id));
  return cua.find((b: any) => b.id === s.scores[t.id]?.submission_id) || cua[cua.length - 1] || null;
}
const coBai = (d: any, s: any) => d.submissions.some((b: any) => b.submitted_for.includes(s.id));

export function InKetQua({ id }: { id: string }) {
  const { data: d, error, reload } = useLoad(() => api(`/api/teacher/sessions/${id}/report/details`, { as: 't' }), [id]);
  const [hs, setHs] = useState('');
  const [phan, setPhan] = useState({ ketQua: true, baiLam: true, tinNhan: true });
  const [kemAnh, setKemAnh] = useState(true);
  const [tin, setTin] = useState<any>(null);
  const [anh, setAnh] = useState<Record<string, string | null>>({});       // null = tải không được
  const dangTai = useRef(new Set<string>());

  const mot = !!hs, kq = phan.ketQua && !mot, bl = phan.baiLam || mot, tn = phan.tinNhan && !mot;
  const dsEm: any[] = useMemo(() => (!d ? [] : mot ? d.students.filter((s: any) => s.id === hs) : d.students.filter((s: any) => coBai(d, s))), [d, hs, mot]);
  const canAnh: string[] = useMemo(() => (!d || !bl || !kemAnh ? [] : [...new Set<string>(dsEm.flatMap((s) => d.tasks.map((t: any) => baiCuaEm(d, s, t)).filter((b: any) => b?.has_image).map((b: any) => b.id)))]), [d, bl, kemAnh, dsEm]);
  const conAnh = canAnh.filter((x) => !(x in anh)).length;

  useEffect(() => {
    if (tn && !tin) api(`/api/teacher/sessions/${id}/report/messages`, { as: 't' }).then(setTin, (e) => { toast(e.message, 'err'); setPhan((p) => ({ ...p, tinNhan: false })); });
  }, [tn, tin, id]);
  useEffect(() => {
    const cho = canAnh.filter((x) => !dangTai.current.has(x)); cho.forEach((x) => dangTai.current.add(x));
    const lam = async () => { for (let x = cho.shift(); x; x = cho.shift()) { const k = x; const r = await api(`/api/teacher/submissions/${k}/image`, { as: 't' }).catch(() => null); setAnh((a) => ({ ...a, [k]: r?.image || null })); } };
    void Promise.all([lam(), lam(), lam()]);
  }, [canAnh]);
  // Tên trang là tên tệp PDF trình duyệt gợi ý
  const tenEm = d?.students.find((s: any) => s.id === hs)?.display_name;
  useEffect(() => {
    if (!d) return;
    const cu = document.title;
    document.title = ['GocHoc', d.session.title, tenEm].filter(Boolean).join('_').replace(/[^\p{L}\p{N}]+/gu, '_');
    return () => { document.title = cu; };
  }, [d, tenEm]);

  if (error) return <div className="page"><ErrorBox text={error} onRetry={reload} /></div>;
  if (!d) return <Loading />;
  const cho = conAnh > 0 || (tn && !tin), hong = canAnh.filter((x) => anh[x] === null).length, rong = !kq && !bl && !tn;
  const choCham = mot ? d.submissions.filter((b: any) => b.status === 'pending' && b.submitted_for.includes(hs)).length : d.pending_grading;
  const vang = d.students.filter((s: any) => !coBai(d, s));

  async function inRa() {
    // Chờ ảnh vẽ xong, nhưng tối đa 5 giây để nút không bao giờ đứng im
    await Promise.race([Promise.all([...document.querySelectorAll<HTMLImageElement>('.in-giay img')].map((i) => i.decode().catch(() => {}))), new Promise((r) => setTimeout(r, 5000))]);
    window.print();
  }

  return (
    <TeacherShell giayIn title="Tải PDF" back={`/gv/phien/${id}/bao-cao`} right={<Btn disabled={cho || rong} onClick={inRa}>{cho ? `⏳ Đang tải${conAnh ? ` ${conAnh} ảnh` : ''}…` : '📄 Lưu PDF / In'}</Btn>}>
      <section className="card no-print">
        <label>Lấy của<select value={hs} onChange={(e) => setHs(e.target.value)}>
          <option value="">Cả lớp ({d.students.length} em)</option>
          {d.students.map((s: any) => <option key={s.id} value={s.id}>{s.display_name}{coBai(d, s) ? '' : ' (chưa nộp bài)'}</option>)}</select></label>
        {!mot && <div className="row wrap in-chon">
          {([['ketQua', 'Kết quả chung'], ['baiLam', 'Phiếu bài làm từng em'], ['tinNhan', 'Tin nhắn']] as const).map(([k, t]) => <label key={k}><input type="checkbox" checked={phan[k]} onChange={(e) => setPhan({ ...phan, [k]: e.target.checked })} /> {t}</label>)}
        </div>}
        {bl && <div className="in-chon"><label><input type="checkbox" checked={kemAnh} onChange={(e) => setKemAnh(e.target.checked)} /> Kèm ảnh các em chụp</label></div>}
        <p className="info">Bấm <b>Lưu PDF / In</b>, rồi ở mục Máy in chọn <b>Lưu dưới dạng PDF</b>. Trên iPad: bấm nút Chia sẻ trong khung in, rồi chọn <b>Lưu vào Tệp</b>.
          {mot ? ' Phiếu này chỉ có bài của em đã chọn, không có tin nhắn và điểm của bạn khác.' : ' Tệp cả lớp có tên, bài làm và lời nhắn của nhiều em. Gửi phụ huynh thì chọn đúng một em ở ô trên.'}</p>
        {choCham > 0 && <p className="info">{mot ? 'Em còn' : 'Còn'} {choCham} bài chờ chấm, chưa tính vào điểm.</p>}
        {hong > 0 && <p className="info">Có {hong} ảnh chưa tải được. <button className="link" onClick={() => { const x = canAnh.filter((k) => anh[k] === null); x.forEach((k) => dangTai.current.delete(k)); setAnh((a) => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== null))); setKemAnh(false); setTimeout(() => setKemAnh(true)); }}>Tải lại</button></p>}
        {tn && tin?.truncated && <p className="info">Phiên có quá nhiều tin nhắn, chỉ in 5000 tin đầu.</p>}
        {rong && <p className="info">Thầy/cô chọn ít nhất một phần.</p>}
      </section>

      <div className="in-giay">
        {kq && <KetQuaChung d={d} vang={vang} />}
        {bl && dsEm.map((s) => <Phieu key={s.id} d={d} s={s} anh={anh} kemAnh={kemAnh} />)}
        {tn && tin && <TinNhan d={d} tin={tin} />}
      </div>
    </TeacherShell>
  );
}

function Dau({ d, ten }: { d: any; ten: string }) {
  const s = d.session;
  return <header><h1>{ten}</h1><p>{[s.title, s.class_name && (/^lớp/i.test(s.class_name) ? s.class_name : `Lớp ${s.class_name}`), s.subject && `Môn ${s.subject}`, s.started_at && new Date(s.started_at).toLocaleDateString('vi-VN')].filter(Boolean).join(' · ')}</p></header>;
}

function KetQuaChung({ d, vang }: { d: any; vang: any[] }) {
  // Tên nhiệm vụ dài: đầu cột ghi 1.1, 1.2… (góc.nhiệm vụ), chú thích ở dưới để bảng vừa khổ giấy dọc
  const goc: string[] = [...new Set<string>(d.tasks.map((t: any) => t.station_id))]; const dem: Record<string, number> = {};
  const ma: string[] = d.tasks.map((t: any) => `${goc.indexOf(t.station_id) + 1}.${(dem[t.station_id] = (dem[t.station_id] || 0) + 1)}`);
  const co = d.students.filter((s: any) => !vang.includes(s)), tb = co.length ? co.reduce((a: number, s: any) => a + s.total, 0) / co.length : 0, tk = thongKeCau(d);
  return <section className="in-phan">
    <Dau d={d} ten="Kết quả buổi học" />
    <p>{d.students.length} học sinh · {co.length} em có nộp bài{co.length > 0 && <> · điểm trung bình các em có nộp: <b>{so(tb)}/{d.max}</b></>}{d.pending_grading > 0 && <> · còn {d.pending_grading} bài chờ chấm, chưa tính điểm</>}</p>
    <table className={d.tasks.length > 12 ? 'nho' : ''}><thead><tr><th>STT</th><th>Họ tên</th><th>Nhóm</th>{ma.map((m) => <th key={m}>{m}</th>)}<th>Tổng</th><th>Thang 10</th></tr></thead>
      <tbody>{d.students.map((s: any, i: number) => { const x = d.tasks.some((t: any) => s.scores[t.id]);
        return <tr key={s.id}><td>{i + 1}</td><td className="trai">{s.display_name}</td><td>{s.group_name || ''}</td>{d.tasks.map((t: any) => <td key={t.id}>{s.scores[t.id] ? so(s.scores[t.id].score) : ''}</td>)}<td><b>{x ? so(s.total) : ''}</b></td><td>{x && d.max ? so((10 * s.total) / d.max) : ''}</td></tr>; })}</tbody></table>
    <p className="chu-thich">{d.tasks.map((t: any, i: number) => `${ma[i]}: ${t.station_name} – ${t.title} (${t.points} điểm)`).join('; ')}.</p>
    {tk.length > 0 && <><h2>Thống kê câu trắc nghiệm</h2>
      <table><thead><tr><th>Góc</th><th>Câu</th><th>Câu hỏi</th><th>Đáp án đúng</th><th>Đúng</th><th>Tỉ lệ</th><th>Ghi chú</th></tr></thead>
        <tbody>{tk.map((c, i) => <tr key={i}><td className="trai">{c.goc}</td><td>{c.cau}</td><td className="trai">{c.q.q}</td><td className="trai">{pa(c.q, c.q.answer)}</td><td>{c.dung}/{c.luot}</td><td>{c.luot ? `${Math.round((100 * c.dung) / c.luot)}%` : ''}</td><td>{!c.luot ? 'Chưa ai làm' : c.dung / c.luot < 0.5 ? <b className="sai">Nên dạy lại</b> : ''}</td></tr>)}</tbody></table></>}
  </section>;
}

function Phieu({ d, s, anh, kemAnh }: { d: any; s: any; anh: Record<string, string | null>; kemAnh: boolean }) {
  const x = d.tasks.some((t: any) => s.scores[t.id]);
  return <section className="in-phan">
    <Dau d={d} ten={`Phiếu bài làm: ${s.display_name}`} />
    <p>{s.group_name || 'Chưa có nhóm'}{VAI[s.role] ? ` · ${VAI[s.role]}` : ''}{x && <> · Tổng điểm: <b>{so(s.total)}/{d.max}</b>{d.max > 0 && <> · Thang 10: <b>{so((10 * s.total) / d.max)}</b></>}</>}</p>
    {!d.tasks.length && <p>Phiên chưa có nhiệm vụ nào.</p>}
    {d.tasks.map((t: any, i: number) => { const b = baiCuaEm(d, s, t), c = t.content || {}, a = b?.answer || {}, nhom = t.scoring_mode !== 'individual', xong = b?.status === 'graded';
      return <article key={t.id}>
        {(i === 0 || d.tasks[i - 1].station_id !== t.station_id) && <h2>{t.station_name}</h2>}
        <div className="in-de"><b>{t.title}</b><span>{nhom ? 'Bài nhóm · ' : ''}{!b ? 'Chưa làm' : xong ? <b>{so(Number(b.score))}/{so(Number(b.max_score))} điểm</b> : 'Chờ chấm'}</span></div>
        {t.type !== 'quiz' && c.prompt && <p className="in-dan">{c.prompt}</p>}
        {b && t.type === 'quiz' && <ol>{(c.questions || []).map((q: any, k: number) => { const chon = a.choices?.[k] ?? null, dung = chon === q.answer;
          return <li key={k}>{q.q}<div>{chon === null ? <span className="sai">Bỏ trống</span> : <span className={dung ? 'dung' : 'sai'}>{dung ? '✓' : '✗'} {pa(q, chon)}</span>}{!dung && <span> · Đáp án đúng: {pa(q, q.answer)}</span>}</div></li>; })}</ol>}
        {b && t.type === 'practice' && <ul className="buoc">{(c.steps || []).map((y: string, k: number) => <li key={k}>{a.checked?.[k] ? '☑' : '☐'} {y}</li>)}</ul>}
        {a.text && <blockquote>{a.text}</blockquote>}
        {b?.has_image && kemAnh && (anh[b.id] ? <img src={anh[b.id]!} alt={`Ảnh bài ${t.title}`} /> : <p className="chu-thich">{b.id in anh ? '(Chưa tải được ảnh)' : '(Đang tải ảnh…)'}</p>)}
        {b?.has_image && !kemAnh && <p className="chu-thich">(Có nộp ảnh, xem trong app)</p>}
        {a.image_deleted && <p className="chu-thich">(Ảnh đã xoá khi dọn dữ liệu cũ)</p>}
        {a.note && <p>Ghi chú của em: {a.note}</p>}
        {xong && b.feedback && <p><b>Nhận xét của thầy/cô:</b> {b.feedback}</p>}
      </article>; })}
  </section>;
}

function TinNhan({ d, tin }: { d: any; tin: any }) {
  const nhom = [...new Map<string, string>([...tin.messages, ...tin.chats].filter((m: any) => m.group_id).map((m: any) => [m.group_id, m.group_name || 'Nhóm đã xoá'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'vi'));
  const chung = tin.messages.filter((m: any) => !m.group_id);
  const dong = (m: any, i: number, ai: string) => <li key={i}><small>{gio(m.created_at)}</small> <b>{ai}:</b> {m.content}</li>;
  const cuaTin = (m: any) => (m.from_teacher ? (/^(thầy|cô)(\s|$)/i.test(m.sender_name || '') ? m.sender_name : `Thầy/cô ${m.sender_name || ''}`.trim()) : m.sender_name || 'Học sinh');
  return <section className="in-phan">
    <Dau d={d} ten="Tin nhắn trong buổi học" />
    {!nhom.length && !chung.length && <p>Phiên này không có tin nhắn nào.</p>}
    {chung.length > 0 && <><h2>Gửi cả lớp</h2><ul className="tin">{chung.map((m: any, i: number) => dong(m, i, cuaTin(m)))}</ul></>}
    {nhom.map(([g, ten]) => { const ms = tin.messages.filter((m: any) => m.group_id === g), cs = tin.chats.filter((m: any) => m.group_id === g);
      return <div key={g}><h2>{ten}</h2>
        {ms.length > 0 && <><h3>Nhắn với thầy/cô</h3><ul className="tin">{ms.map((m: any, i: number) => dong(m, i, cuaTin(m)))}</ul></>}
        {cs.length > 0 && <><h3>Hỏi bot</h3><ul className="tin">{cs.map((m: any, i: number) => dong(m, i, m.role === 'bot' ? `Bot (${m.station_name})` : m.student_name || 'Học sinh'))}</ul></>}
      </div>; })}
  </section>;
}
