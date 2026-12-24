import { useState } from 'react';
import { api, setToken } from '../api';
import { Btn, ErrorPage, Hoi, Loading, Modal, go, toast, useLoad } from '../ui';
import { TaoTuWord } from './TaoTuWord';
import { DonDuLieu } from './DonDuLieu';

export const SUBJECTS = ['Tiếng Việt', 'Toán', 'Khoa học', 'Lịch sử và Địa lí', 'Đạo đức', 'Tin học', 'Công nghệ', 'Tiếng Anh', 'Âm nhạc', 'Mĩ thuật', 'Hoạt động trải nghiệm', 'Tự nhiên và Xã hội'];

/** Khung chung các trang thầy cô. `onBack` để trang soạn bài kịp lưu trước khi rời; `giayIn` giữ kiểu chữ của bản in PDF: chỉ thanh đầu trang theo kiểu chung. */
export function TeacherShell({ title, back, onBack, children, right, giayIn }: { title: string; back?: string; onBack?: () => unknown; children: React.ReactNode; right?: React.ReactNode; giayIn?: boolean }) {
  const thanh = (
      <header className="topbar">
        {back !== undefined ? <button type="button" className="link" aria-label="Quay lại" onClick={() => (onBack ? onBack() : go(back))}>←</button> : <span className="logo">🦉</span>}
        <h1>{title}</h1>
        <div className="spacer" />
        {right}
      </header>);
  return (
    <div className={`shell ${giayIn ? '' : 'lop'}`}>
      {giayIn ? <div className="lop lop-thanh">{thanh}</div> : thanh}
      <main className="page">{children}</main>
    </div>
  );
}

const GON = 6;
export function TeacherHome() {
  const { data, error, reload } = useLoad(() => api('/api/teacher/me', { as: 't' }), []);
  const [mo, setMo] = useState<'moi' | 'word' | 'lop' | 'don' | 'khac' | null>(null);
  const [bai, setBai] = useState<any>(null);          // bài đang mở hộp "Việc khác"
  const [xoa, setXoa] = useState<any>(null);
  const [tim, setTim] = useState('');
  const [het, setHet] = useState(false);
  if (error && !data) return <ErrorPage text={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { me, classes, sessions } = data, dong = () => setMo(null);
  const k = tim.trim().toLowerCase(), hop = (s: any) => !k || [s.title, s.subject, s.class_name].some((x) => String(x || '').toLowerCase().includes(k));
  const dangDay = sessions.filter((s: any) => s.status === 'running' || s.status === 'lobby'), sapDay = sessions.filter((s: any) => s.status === 'draft' && hop(s)), daDay = sessions.filter((s: any) => s.status === 'ended' && hop(s));
  const vaoLop = (s: any) => go(`/gv/phien/${s.id}/lop-hoc`), ketQua = (s: any) => go(`/gv/phien/${s.id}/bao-cao`);
  async function dungLai(s: any) { const r = await api(`/api/teacher/sessions/${s.id}/duplicate`, { as: 't', body: {} }); toast('Đã chép thành bài mới. Bài cũ vẫn giữ nguyên'); go(`/gv/phien/${r.id}`); }

  const the = (s: any) => (
    <section key={s.id} className="card nha-bai" aria-label={s.title}>
      <div className="grow"><h3>{s.title}</h3>
        <p>{[s.subject, s.class_name ? `Lớp ${String(s.class_name).replace(/^lớp\s+/i, '')}` : 'Chưa chọn lớp', s.tasks ? `${s.stations} góc, ${s.tasks} nhiệm vụ` : 'Chưa có nhiệm vụ'].filter(Boolean).join(' · ')}</p>
        {s.shared && <p>👥 Đồng nghiệp chia sẻ</p>}
        {s.status === 'ended' && s.pending > 0 && <p className="nha-cho">✍️ Còn {s.pending} bài chờ chấm</p>}</div>
      <div className="row">
        {s.status === 'ended' ? <Btn kind="soft" onClick={() => ketQua(s)}>📈 Xem kết quả</Btn>
          : s.tasks ? <><Btn kind="soft" onClick={() => vaoLop(s)}>▶ Vào lớp dạy</Btn><Btn kind="ghost" onClick={() => go(`/gv/phien/${s.id}`)}>✏️ Sửa</Btn></>
            : <Btn kind="soft" onClick={() => go(`/gv/phien/${s.id}`)}>✏️ Soạn tiếp</Btn>}
        <span className="spacer" /><Btn kind="ghost" title={`Việc khác với bài ${s.title}`} onClick={() => setBai(s)}>⋯</Btn>
      </div>
    </section>);

  return (
    <TeacherShell title={`Chào ${me.full_name}`} right={<button type="button" className="link nha-thoat" onClick={() => { setToken('t', null); window.dispatchEvent(new Event('gochoc-auth')); }}>Thoát</button>}>
      {dangDay.map((s: any) => (
        <section key={s.id} className="card nha-dang" aria-label={s.title}><div className="grow"><small>{s.status === 'running' ? '🟢 Đang học' : '🚪 Đang chờ các em vào'}</small><h2>{s.title}</h2><p>{[s.subject, s.class_name, `mã vào lớp ${s.join_code}`].filter(Boolean).join(' · ')}</p></div>
          <Btn onClick={() => vaoLop(s)}>Quay lại lớp →</Btn></section>))}

      <div className="row between wrap nha-dau"><h2>Bài dạy của tôi</h2><Btn onClick={() => setMo('moi')}>＋ Soạn bài mới</Btn></div>
      {sessions.length > GON && <input type="search" value={tim} onChange={(e) => setTim(e.target.value)} placeholder="🔎 Tìm bài theo tên, môn hoặc lớp" aria-label="Tìm bài" />}
      {!sessions.length && <section className="card nha-trong"><h3>Ba bước để có tiết học theo góc</h3>
        <ol className="nha-buoc"><li><b>Soạn bài</b> trên máy, hoặc lấy từ tệp Word có sẵn.</li><li><b>Chiếu mã</b> lên bảng cho các em quét.</li><li><b>Bấm bắt đầu</b>, app lo đồng hồ, chấm trắc nghiệm và ghi điểm.</li></ol>
        <Btn onClick={() => setMo('moi')}>＋ Soạn bài đầu tiên</Btn></section>}
      {sessions.length > 0 && !k && !sapDay.length && !daDay.length && <p className="muted">Các bài khác thầy cô soạn sẽ hiện ở đây.</p>}
      {sapDay.length > 0 && <><h3 className="nha-muc">Chưa dạy</h3><div className="nha-luoi">{sapDay.map(the)}</div></>}
      {daDay.length > 0 && <><h3 className="nha-muc">Đã dạy</h3><div className="nha-luoi">{(het || k ? daDay : daDay.slice(0, GON)).map(the)}</div>
        {!het && !k && daDay.length > GON && <Btn kind="ghost" onClick={() => setHet(true)}>Xem thêm {daDay.length - GON} bài đã dạy</Btn>}</>}
      {k && !sapDay.length && !daDay.length && <p className="lop-trong">Không có bài nào khớp “{tim}”.</p>}

      <div className="row between wrap nha-dau"><h2>Lớp của tôi</h2><Btn kind="ghost" onClick={() => setMo('lop')}>＋ Thêm lớp</Btn></div>
      <div className="nha-lop">{classes.map((c: any) => <button key={c.id} type="button" className="card" onClick={() => go(`/gv/lop/${c.id}`)}><b>{c.name}</b><small>{c.students} em{c.from_lti ? ' · từ OPEN-EDU' : ''}</small></button>)}
        {!classes.length && <p>Chưa có lớp. Thầy cô mở app từ OPEN-EDU là có sẵn lớp, hoặc bấm “Thêm lớp” rồi dán danh sách học sinh.</p>}</div>

      <div className="row wrap lop-phu"><Btn kind="ghost" onClick={() => setMo('don')}>🧹 Dọn dữ liệu cũ</Btn><Btn kind="ghost" onClick={() => setMo('khac')}>⚙️ Cài đặt</Btn></div>

      {mo === 'moi' && <Modal title="Soạn bài mới" onClose={dong}><div className="sb-hai">
        <button type="button" onClick={() => go('/gv/phien/moi')}><span aria-hidden>✏️</span><b>Tự soạn</b><small>Gõ từng góc, từng nhiệm vụ. App hướng dẫn qua 3 bước.</small></button>
        <button type="button" onClick={() => setMo('word')}><span aria-hidden>📄</span><b>Lấy từ tệp Word</b><small>Đã có bài soạn hoặc phiếu bài tập? App tự tách góc và câu hỏi.</small></button></div>
        {sessions.length > 0 && <p className="muted">Muốn dùng lại bài cũ: bấm nút ⋯ ở bài đó, chọn “Dùng lại cho lớp khác”.</p>}</Modal>}
      {mo === 'word' && <TaoTuWord classes={classes} onClose={dong} />}
      {mo === 'don' && <DonDuLieu onClose={dong} onDone={reload} />}
      {mo === 'lop' && <NewClass onClose={dong} onDone={(id) => go(`/gv/lop/${id}`)} />}
      {mo === 'khac' && <Modal title="Cài đặt" onClose={dong}><div className="lop-hang nut"><Btn kind="ghost" onClick={() => go('/gv/lti')}>🔗 Kết nối với OPEN-EDU</Btn></div>
        <p>🦉 <b>Bạn Cú</b> {data.ai ? 'đang trò chuyện bằng AI.' : 'đang trả lời các em theo gợi ý và kiến thức thầy cô soạn trong bài. Muốn Cú trò chuyện bằng AI, người quản trị thêm khoá GEMINI_API_KEY khi cài app.'}</p></Modal>}
      {bai && <Modal title={bai.title} onClose={() => setBai(null)}><div className="lop-hang nut">
        <Btn kind="ghost" onClick={() => dungLai(bai)}>📋 Dùng lại cho lớp khác</Btn>
        {bai.status !== 'draft' && <Btn kind="ghost" onClick={() => vaoLop(bai)}>▶ Mở màn hình lớp học</Btn>}
        <Btn kind="ghost" onClick={() => go(`/gv/phien/${bai.id}`)}>✏️ Sửa bài soạn</Btn>
        {bai.status !== 'draft' && <Btn kind="ghost" onClick={() => ketQua(bai)}>📈 Xem kết quả</Btn>}
        {!bai.shared && <Btn kind="danger" onClick={() => { setXoa(bai); setBai(null); }}>🗑️ Xoá bài này</Btn>}</div></Modal>}
      {xoa && <Hoi title={`Xoá “${xoa.title}”?`} nut="Xoá hẳn" khong="Giữ lại" nguyHiem onClose={() => setXoa(null)} onYes={async () => { await api(`/api/teacher/sessions/${xoa.id}`, { as: 't', method: 'DELETE' }); setXoa(null); toast('Đã xoá'); await reload(); }}>
        <p>{xoa.status === 'draft' ? 'Bài soạn này sẽ mất và không lấy lại được.' : 'Bài soạn, bài làm và điểm của các em trong bài này sẽ mất và không lấy lại được.'}</p></Hoi>}
    </TeacherShell>
  );
}

export function NewClass({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const [name, setName] = useState('');
  const [grade, setGrade] = useState(5);
  return (
    <Modal title="Thêm lớp" onClose={onClose}>
      <label>Tên lớp<input autoFocus value={name} placeholder="Ví dụ: 5A2" onChange={(e) => setName(e.target.value)} /></label>
      <div className="row wrap" role="group" aria-label="Khối"><b>Khối</b>{[1, 2, 3, 4, 5].map((g) => <button key={g} type="button" className={`chip ${grade === g ? 'on' : ''}`} aria-pressed={grade === g} onClick={() => setGrade(g)}>{g}</button>)}</div>
      <Btn disabled={!name.trim()} onClick={async () => { const r = await api('/api/teacher/classes', { as: 't', body: { name, grade } }); onDone(r.id); }}>Tạo lớp</Btn>
    </Modal>
  );
}
