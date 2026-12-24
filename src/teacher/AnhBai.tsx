import { useEffect, useRef, useState } from 'react';
import { api } from '../api';

/** Ảnh bài làm, chỉ tải khi sắp cuộn tới: lớp nộp nhiều ảnh thì trang vẫn mở nhanh. */
export function AnhBai({ id }: { id: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [tt, setTt] = useState<'cho' | 'tai' | 'loi'>('cho');
  const o = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tt !== 'cho' || !o.current) return;
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setTt('tai'); }, { rootMargin: '400px' });
    io.observe(o.current); return () => io.disconnect();
  }, [tt]);
  useEffect(() => {
    if (tt !== 'tai') return;
    let con = true;
    api(`/api/teacher/submissions/${id}/image`, { as: 't' }).then((r) => { if (con) { if (r.image) setSrc(r.image); else setTt('loi'); } }, () => { if (con) setTt('loi'); });
    return () => { con = false; };
  }, [tt, id]);
  if (src) return <img src={src} alt="Ảnh bài làm của học sinh" className="sub-img" />;
  return <div ref={o} className="anh-cho">{tt === 'loi' ? <><span>Chưa tải được ảnh.</span><button type="button" className="link" onClick={() => setTt('tai')}>Tải lại</button></> : '📷 Đang tải ảnh…'}</div>;
}
