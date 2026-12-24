import { useRef, useState } from 'react';
import { api } from '../api';
import { Btn, ErrorBox, Loading, useLoad } from '../ui';

// Thầy/cô bấm "Chọn bài trong app" ở OPEN-EDU → chọn phiên → app kí LtiDeepLinkingResponse và gửi về nền tảng
export function DeepLinkPicker({ ticket }: { ticket: string }) {
  const { data, error } = useLoad(() => api('/api/teacher/me', { as: 't' }), []);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const form = useRef<HTMLFormElement>(null);
  const [resp, setResp] = useState<{ returnUrl: string; jwt: string } | null>(null);
  if (error) return <div className="page"><ErrorBox text={error} /></div>;
  if (!data) return <Loading />;
  const mine = data.sessions.filter((s: any) => !s.shared);

  return (
    <div className="lop"><div className="page narrow-page">
      <h2>📌 Chọn bài dạy GócHọc để giao cho lớp</h2>
      <p className="muted">Mỗi bài dạy chọn sẽ thành một Trang học trên OPEN-EDU, có cột điểm riêng. HS bấm vào là vào đúng bài dạy, không cần mã.</p>
      {!mine.length && <div className="card">Thầy/cô chưa soạn bài dạy nào. <a href="#/gv" target="_blank">Mở GócHọc AI ở thẻ mới</a> để soạn, rồi quay lại bấm “Chọn bài trong app”.</div>}
      {mine.map((s: any) => (
        <label key={s.id} className={`card pick ${sel.has(s.id) ? 'on' : ''}`}>
          <input type="checkbox" checked={sel.has(s.id)} onChange={() => { const n = new Set(sel); n.has(s.id) ? n.delete(s.id) : n.add(s.id); setSel(n); }} />
          <div><b>{s.title}</b><div className="muted">{s.subject || ''} · {s.stations} góc · {s.class_name ? `đang ở ${s.class_name} (giao cho lớp khác thì tự tạo bản sao)` : 'chưa gắn lớp (sẽ gắn vào lớp này)'}</div></div>
        </label>
      ))}
      <Btn kind="big" disabled={!sel.size} onClick={async () => {
        const r = await api('/api/teacher/deeplink', { as: 't', body: { ticket, session_ids: [...sel] } });
        setResp(r);
        setTimeout(() => form.current?.submit(), 50);
      }}>Giao {sel.size || ''} bài dạy cho lớp →</Btn>
      {resp && (
        <form ref={form} method="post" action={resp.returnUrl}>
          <input type="hidden" name="JWT" value={resp.jwt} />
          <p>Đang gửi về nền tảng… <button type="submit" className="link">Bấm vào đây nếu chưa chuyển</button></p>
        </form>
      )}
    </div></div>
  );
}
