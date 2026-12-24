import { useState } from 'react';
import { api, setToken } from '../api';
import { Btn, ErrorBox, Loading, Modal, go, toast, useLoad } from '../ui';
import { TaoTuWord } from './TaoTuWord';
import { DonDuLieu } from './DonDuLieu';

export const SUBJECTS = ['Tiếng Việt', 'Toán', 'Khoa học', 'Lịch sử và Địa lí', 'Đạo đức', 'Tin học', 'Công nghệ', 'Tiếng Anh', 'Âm nhạc', 'Mĩ thuật', 'Hoạt động trải nghiệm', 'Tự nhiên và Xã hội'];
const STATUS: Record<string, string> = { draft: '📝 Nháp', lobby: '🚪 Phòng chờ', running: '🟢 Đang học', ended: '🏁 Đã xong' };

export function TeacherShell({ title, back, children, right }: { title: string; back?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="shell">
      <header className="topbar">
        {back !== undefined ? <button className="link" onClick={() => go(back)}>←</button> : <span className="logo">🦉</span>}
        <h1>{title}</h1>
        <div className="spacer" />
        {right}
      </header>
      <main className="page">{children}</main>
    </div>
  );
}

export function TeacherHome() {
  const { data, error, reload } = useLoad(() => api('/api/teacher/me', { as: 't' }), []);
  const [newSes, setNewSes] = useState(false);
  const [tuWord, setTuWord] = useState(false);
  const [don, setDon] = useState(false);
  const [newClass, setNewClass] = useState(false);
  if (error) return <div className="page"><ErrorBox text={error} onRetry={reload} /></div>;
  if (!data) return <Loading />;
  const { me, classes, sessions } = data;

  return (
    <TeacherShell title="GócHọc AI" right={<>
      <span className="who">👩‍🏫 {me.full_name}</span>
      <button className="link" onClick={() => { setToken('t', null); window.dispatchEvent(new Event('gochoc-auth')); }}>Thoát</button>
    </>}>
      {!data.ai && <div className="info">🤖 Bot đang chạy <b>chế độ gợi ý theo nội dung thầy/cô nhập</b>. Muốn bot trò chuyện bằng AI: đặt <code>GEMINI_API_KEY</code> (miễn phí) khi triển khai.</div>}

      <section>
        <div className="row between"><h2>📚 Phiên học</h2><div className="row"><Btn kind="soft" onClick={() => setTuWord(true)}>📄 Tạo từ tệp Word</Btn><Btn onClick={() => setNewSes(true)}>＋ Tạo phiên</Btn></div></div>
        {!sessions.length && <div className="card muted">Chưa có phiên nào. Bấm <b>＋ Tạo phiên</b> để soạn bài dạy theo góc đầu tiên, hoặc <b>📄 Tạo từ tệp Word</b> nếu đã có bài soạn sẵn.</div>}
        <div className="grid">
          {sessions.map((s: any) => (
            <div key={s.id} className="card session-card">
              <div className="row between"><span className="badge">{STATUS[s.status]}</span>{s.shared && <span className="badge soft">Đồng GV</span>}</div>
              <h3>{s.title}</h3>
              <p className="muted">{s.subject || 'Chưa chọn môn'} · {s.class_name || 'chưa gắn lớp'} · {s.stations} góc · {s.device_mode === 'shared' ? '📱👥 máy chung' : '📱 máy riêng'}</p>
              {s.status !== 'draft' && s.status !== 'ended' && <p>Mã vào lớp: <b className="code">{s.join_code}</b></p>}
              <div className="row wrap">
                <Btn kind="soft" onClick={() => go(`/gv/phien/${s.id}`)}>✏️ Soạn</Btn>
                <Btn onClick={() => go(`/gv/phien/${s.id}/lop-hoc`)}>{s.status === 'running' ? '📊 Điều khiển' : '▶️ Lên lớp'}</Btn>
                <Btn kind="ghost" onClick={() => go(`/gv/phien/${s.id}/bao-cao`)}>📈 Báo cáo</Btn>
                <Btn kind="ghost" title="Nhân bản để dùng lại cho lớp khác" onClick={async () => { const r = await api(`/api/teacher/sessions/${s.id}/duplicate`, { as: 't', body: {} }); toast('Đã nhân bản'); go(`/gv/phien/${r.id}`); }}>⧉</Btn>
                {!s.shared && <Btn kind="ghost" title="Xoá phiên" onClick={async () => {
                  if (!confirm(`Xoá phiên “${s.title}” cùng toàn bộ bài nộp? Không hoàn tác được.`)) return;
                  await api(`/api/teacher/sessions/${s.id}`, { as: 't', method: 'DELETE' }); reload();
                }}>🗑️</Btn>}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="row between"><h2>👧🧒 Lớp của thầy/cô</h2><Btn kind="soft" onClick={() => setNewClass(true)}>＋ Thêm lớp</Btn></div>
        <div className="grid small">
          {classes.map((c: any) => (
            <button key={c.id} className="card class-card" onClick={() => go(`/gv/lop/${c.id}`)}>
              <b>{c.name}</b><span className="muted">{c.students} HS {c.from_lti ? '· từ OPEN-EDU' : ''}</span>
            </button>
          ))}
          {!classes.length && <div className="card muted">Chưa có lớp. Mở app từ OPEN-EDU sẽ tự có lớp; hoặc thêm lớp và dán danh sách HS.</div>}
        </div>
      </section>

      <section className="row wrap">
        <Btn kind="ghost" onClick={() => go('/gv/lti')}>🔗 Kết nối LTI 1.3 (OPEN-EDU, Moodle…)</Btn>
        <Btn kind="ghost" onClick={() => setDon(true)}>🧹 Dọn dữ liệu cũ</Btn>
      </section>

      {newSes && <NewSession classes={classes} onClose={() => setNewSes(false)} />}
      {don && <DonDuLieu onClose={() => setDon(false)} onDone={reload} />}
      {tuWord && <TaoTuWord classes={classes} onClose={() => setTuWord(false)} />}
      {newClass && <NewClass onClose={() => setNewClass(false)} onDone={(id) => go(`/gv/lop/${id}`)} />}
    </TeacherShell>
  );
}

function NewSession({ classes, onClose }: { classes: any[]; onClose: () => void }) {
  const [f, setF] = useState({ title: '', subject: 'Tiếng Việt', class_id: classes[0]?.id || '', grade_level: 5 });
  return (
    <Modal title="Tạo phiên học" onClose={onClose}>
      <label>Tên bài / phiên<input autoFocus value={f.title} placeholder="Ví dụ: Ôn tập văn tả người" onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <div className="row">
        <label className="grow">Môn<select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })}>{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select></label>
        <label>Khối<select value={f.grade_level} onChange={(e) => setF({ ...f, grade_level: +e.target.value })}>{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => <option key={g} value={g}>Lớp {g}</option>)}</select></label>
      </div>
      <label>Lớp học<select value={f.class_id} onChange={(e) => setF({ ...f, class_id: e.target.value })}>
        <option value="">— chọn sau —</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <p className="muted">App tạo sẵn 4 góc mẫu; thầy/cô sửa tên góc, thêm nhiệm vụ ở bước sau.</p>
      <Btn kind="big" onClick={async () => { const r = await api('/api/teacher/sessions', { as: 't', body: f }); go(`/gv/phien/${r.id}`); }}>Tạo và soạn góc →</Btn>
    </Modal>
  );
}

function NewClass({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const [name, setName] = useState('');
  const [grade, setGrade] = useState(5);
  return (
    <Modal title="Thêm lớp" onClose={onClose}>
      <div className="row">
        <label className="grow">Tên lớp<input autoFocus value={name} placeholder="5A2" onChange={(e) => setName(e.target.value)} /></label>
        <label>Khối<select value={grade} onChange={(e) => setGrade(+e.target.value)}>{[1, 2, 3, 4, 5].map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
      </div>
      <Btn kind="big" onClick={async () => { const r = await api('/api/teacher/classes', { as: 't', body: { name, grade } }); onDone(r.id); }}>Tạo lớp</Btn>
    </Modal>
  );
}
