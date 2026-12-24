import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Btn, Modal, toast, useLoad } from '../ui';

const CAU_NHANH = ['Cho em xin gợi ý', 'Em chưa hiểu đề bài'];

/** Hỏi trợ giảng của góc (bot), mở đè lên bài đang làm nên không mất bài. */
export function HoiCu({ stationId, onClose }: { stationId: string; onClose: () => void }) {
  const { data, error, setData } = useLoad(() => api(`/api/me/chat?station_id=${stationId}`, { as: 's' }), [stationId]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const chats = data?.chats || [];
  useEffect(() => { box.current?.scrollTo(0, box.current.scrollHeight); }, [data, busy]);

  async function hoi(cau: string) {
    const m = cau.trim();
    if (!m || busy) return;
    setBusy(true); setMsg('');
    setData({ chats: [...chats, { id: 'tmp', role: 'student', content: m }] });
    try {
      const r = await api('/api/me/chat', { as: 's', body: { station_id: stationId, message: m } });
      setData({ chats: [...chats, { id: 'a' + Date.now(), role: 'student', content: m }, { id: 'b' + Date.now(), role: 'bot', content: r.text }] });
    } catch (e: any) { toast(e.message, 'err'); setData({ chats }); setMsg(m); }
    finally { setBusy(false); }
  }
  return (
    <Modal title="🦉 Hỏi Cú" onClose={onClose}>
      <div className="hs-chat">
        <div className="chat-box" ref={box}>
          <div className="bubble bot">Chào em! Mình là Cú. Em cần gợi ý thì hỏi mình nhé 😊</div>
          {error && !data && <p className="err-text">{error}</p>}
          {chats.map((c: any) => <div key={c.id} className={`bubble ${c.role}`}>{c.content}</div>)}
          {busy && <div className="bubble bot">Cú đang nghĩ…</div>}
        </div>
        <div className="row wrap">{CAU_NHANH.map((q) => <button key={q} type="button" className="chip" disabled={busy} onClick={() => void hoi(q)}>{q}</button>)}</div>
        <form className="row" onSubmit={(e) => { e.preventDefault(); void hoi(msg); }}>
          <input className="grow" value={msg} maxLength={500} onChange={(e) => setMsg(e.target.value)} placeholder="Em viết câu hỏi…" aria-label="Câu hỏi của em" />
          <button className="btn hs-chinh gon" type="submit" disabled={busy || !msg.trim()}>Gửi</button>
        </form>
      </div>
    </Modal>
  );
}

const NHAN_NHANH = ['Nhóm em chưa hiểu nhiệm vụ', 'Máy bị lỗi', 'Nhóm em xong rồi ạ', 'Nhóm em cần thêm thời gian'];
export function GoiThayCo({ onClose }: { onClose: () => void }) {
  const [t, setT] = useState('');
  return (
    <Modal title="🙋 Gọi thầy cô" onClose={onClose}>
      <div className="hs-chat">
        <p>Em cần thầy cô giúp gì?</p>
        <div className="hs-ds">{NHAN_NHANH.map((q) => <button key={q} type="button" className={`hs-chon ${t === q ? 'on' : ''}`} aria-pressed={t === q} onClick={() => setT(q)}>{q}</button>)}</div>
        <textarea rows={2} value={t} maxLength={300} onChange={(e) => setT(e.target.value)} placeholder="Hoặc em tự viết…" aria-label="Lời nhắn cho thầy cô" />
        <Btn className="hs-chinh" onClick={async () => {
          if (t.trim()) await api('/api/me/message', { as: 's', body: { content: t } }); else await api('/api/me/help', { as: 's', body: {} });
          toast('Đã báo thầy cô rồi nhé'); onClose();
        }}>Gửi thầy cô</Btn>
      </div>
    </Modal>
  );
}
