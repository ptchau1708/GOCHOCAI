import { useEffect, useMemo } from 'react';
import { duongQr, taoQr } from './qr';

/** Chiếu lên bảng: mã QR và 4 số thật to, kèm nhóm nào đã vào. */
export function ChieuMa({ code, title, groups, shared, onClose }: { code: string; title: string; groups: any[]; shared: boolean; onClose: () => void }) {
  const qr = useMemo(() => duongQr(taoQr(`${location.origin}/#/vao/${code}`)), [code]);
  useEffect(() => {
    document.documentElement.requestFullscreen?.().catch(() => {});
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', f);
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', f); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };
  }, []);
  return (
    <div className="chieu" role="dialog" aria-label="Chiếu mã vào lớp">
      <header><b>{title}</b><button type="button" className="btn ghost" onClick={onClose}>✕ Đóng</button></header>
      <main>
        <figure><svg viewBox={`0 0 ${qr.canh} ${qr.canh}`} role="img" aria-label="Mã QR vào lớp" shapeRendering="crispEdges"><rect width={qr.canh} height={qr.canh} fill="#fff" /><path d={qr.d} fill="#000" /></svg>
          <figcaption>Mở máy ảnh, đưa vào mã này</figcaption></figure>
        <section>
          <p>Hoặc vào <b>{location.host}</b>, bấm “Em là học sinh”, gõ:</p>
          <div className="chieu-so" aria-label={`Mã lớp ${code.split('').join(' ')}`}>{code.split('').map((c, i) => <span key={i}>{c}</span>)}</div>
        </section>
      </main>
      {shared && groups.length > 0 && <footer>{groups.map((g) => <span key={g.id} className={g.active_student_id ? 'vao' : ''}>{g.emoji} {g.name} {g.active_student_id ? '✓' : '…'}</span>)}</footer>}
    </div>
  );
}
