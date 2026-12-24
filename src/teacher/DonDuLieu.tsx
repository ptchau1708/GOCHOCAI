import { useState } from 'react';
import { api } from '../api';
import { Btn, ErrorBox, Loading, Modal, useLoad } from '../ui';

const GOI = 500 * 1024 * 1024;       // gói miễn phí của Supabase
const mb = (n: number) => (n < 1024 * 1024 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',')} MB`);

export function DonDuLieu({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { data, error, reload } = useLoad(() => api('/api/teacher/storage', { as: 't' }), []);
  const [chon, setChon] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<'media' | 'all'>('media');
  const [chac, setChac] = useState(false);
  const [xong, setXong] = useState('');
  const doi = (s: Set<string>) => { setChon(s); setChac(false); };

  const ds: any[] = data?.sessions || [], da = ds.filter((s) => chon.has(s.id)), giu = mode === 'all' ? da.filter((s) => s.unsent > 0) : [];
  const cong = (k: string) => da.reduce((a, s) => a + s[k], 0), tl = data ? Math.min(100, (100 * data.database_bytes) / GOI) : 0;
  const cu = (ngay: number) => doi(new Set(ds.filter((s) => s.ended_at && Date.now() - new Date(s.ended_at).getTime() > ngay * 86400000).map((s) => s.id)));

  async function don() {
    const r = await api('/api/teacher/storage/clean', { as: 't', body: { mode, session_ids: [...chon] } });
    setXong([mode === 'all' ? `Đã xoá hẳn ${r.sessions} bài dạy.` : `Đã xoá ${r.images} ảnh và ${r.messages} tin nhắn của ${r.sessions} bài dạy. Điểm và câu trả lời vẫn còn.`,
      r.skipped > 0 && `Giữ lại ${r.skipped} bài dạy vì còn điểm chưa gửi xong về OPEN-EDU.`,
      r.sessions > 0 && (r.compacted ? `Kho nhẹ đi ${mb(r.freed_bytes)}.` : 'Con số dung lượng có thể chưa giảm ngay, nhưng chỗ trống sẽ được dùng lại cho bài mới.')].filter(Boolean).join(' '));
    doi(new Set()); await reload(); onDone();
  }

  return (
    <Modal wide title="🧹 Dọn dữ liệu cũ" onClose={onClose}>
      {error ? <ErrorBox text={error} onRetry={reload} /> : !data ? <Loading /> : <>
        <p>Kho Supabase đang dùng <b>{mb(data.database_bytes)}</b> trong 500 MB của gói miễn phí. Riêng GócHọc AI: <b>{mb(data.app_bytes)}</b>, phần còn lại là OPEN-EDU và các app khác chung kho.</p>
        <div className="kho"><div style={{ width: `${Math.max(1, tl)}%` }} className={tl > 80 ? 'day' : ''} /></div>
        {tl > 80 && <p className="card err-box">⚠️ Kho sắp đầy. Khi đầy, học sinh sẽ không nộp bài được, thầy/cô nên dọn sớm.</p>}
        {xong && <p className="info">✅ {xong}</p>}
        {!ds.length ? <p className="muted">Chưa có bài dạy nào đã kết thúc để dọn. Bài chưa bấm Kết thúc không hiện ở đây.</p> : <>
          <div className="row wrap"><span>Chọn nhanh, bài đã dạy xong hơn:</span>{[[30, '1 tháng'], [90, '3 tháng'], [180, '6 tháng'], [365, '1 năm']].map(([n, t]) => <button key={n} className="chip" onClick={() => cu(+n)}>{t}</button>)}<button className="chip" onClick={() => doi(new Set())}>Bỏ chọn</button></div>
          <div className="scroll-x don-ds"><table className="table"><thead><tr><th></th><th>Bài dạy</th><th>Kết thúc</th><th>Bài nộp</th><th>Ảnh</th><th>Tin nhắn</th></tr></thead>
            <tbody>{ds.map((s) => <tr key={s.id}>
              <td><input type="checkbox" aria-label={`Chọn ${s.title}`} checked={chon.has(s.id)} onChange={(e) => { const x = new Set(chon); if (e.target.checked) x.add(s.id); else x.delete(s.id); doi(x); }} /></td>
              <td><b>{s.title}</b><br /><small className="muted">{s.class_name || 'chưa gắn lớp'}{s.pending > 0 && ` · còn ${s.pending} bài chờ chấm`}{s.unsent > 0 && ' · còn điểm chưa gửi về OPEN-EDU'}</small></td>
              <td>{s.ended_at ? new Date(s.ended_at).toLocaleDateString('vi-VN') : ''}</td><td>{s.submissions}</td><td>{s.images ? `${s.images} (${mb(s.image_bytes)})` : 0}</td><td>{s.messages}</td></tr>)}</tbody></table></div>
          <div className="choice-row">
            <button className={`choice ${mode === 'media' ? 'on' : ''}`} onClick={() => { setMode('media'); setChac(false); }}><b>🖼️ Chỉ xoá ảnh và tin nhắn</b><small>Giữ điểm, câu trả lời, nhận xét và báo cáo. Ảnh chưa chấm cũng được giữ. Nên dùng cách này.</small></button>
            <button className={`choice ${mode === 'all' ? 'on' : ''}`} onClick={() => { setMode('all'); setChac(false); }}><b>🗑️ Xoá hẳn bài dạy</b><small>Mất cả bài soạn, bài nộp, điểm trong GócHọc AI. Điểm đã gửi về OPEN-EDU vẫn còn ở đó.</small></button>
          </div>
          {da.length > 0 && <>
            <div className="card err-box"><p><b>{mode === 'media' ? `Sẽ xoá ${cong('old_images')} ảnh${cong('old_images') ? ` (${mb(cong('old_image_bytes'))})` : ''} và ${cong('messages')} tin nhắn của ${da.length} bài dạy.` : `Sẽ xoá hẳn ${da.length} bài dạy cùng ${cong('submissions')} bài nộp.`}</b> Không lấy lại được.</p>
              {mode === 'all' && <p>Bài đã giao trên OPEN-EDU từ các bài dạy này sẽ không mở được nữa. Điểm tích luỹ (XP) của các em cũng giảm theo khi được tính lại.</p>}
              {cong('pending') > 0 && <p>Còn {cong('pending')} bài chưa chấm{mode === 'all' ? ' sẽ mất theo' : cong('images') > cong('old_images') ? `, ${cong('images') - cong('old_images')} ảnh trong đó được giữ lại` : ''}.</p>}
              {giu.length > 0 && <p>{giu.length} bài dạy còn điểm chưa gửi về OPEN-EDU sẽ được giữ lại.</p>}
              <label className="in-chon"><span><input type="checkbox" checked={chac} onChange={(e) => setChac(e.target.checked)} /> Tôi đã tải Excel hoặc PDF những gì cần giữ</span></label></div>
            <Btn kind="danger" disabled={!chac} onClick={don}>{mode === 'media' ? `Xoá ảnh và tin nhắn của ${da.length} bài dạy` : `Xoá hẳn ${da.length} bài dạy`}</Btn>
          </>}
        </>}
      </>}
    </Modal>
  );
}
