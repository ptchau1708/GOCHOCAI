import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

// ── Định tuyến theo # (không cần cấu hình máy chủ) ────────────
export function useRoute() {
  const [hash, setHash] = useState(() => location.hash.slice(1) || '/');
  useEffect(() => {
    const f = () => setHash(location.hash.slice(1) || '/');
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return hash;
}
export const go = (path: string) => { location.hash = path; };

// ── Thông báo nhỏ ─────────────────────────────────────────────
let pushToast: (t: { text: string; kind?: 'ok' | 'err' }) => void = () => {};
export const toast = (text: string, kind: 'ok' | 'err' = 'ok') => pushToast({ text, kind });
export function Toasts() {
  const [items, setItems] = useState<{ id: number; text: string; kind?: string }[]>([]);
  useEffect(() => {
    pushToast = (t) => {
      const id = Date.now() + Math.random();
      setItems((x) => [...x, { id, ...t }]);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 3500);
    };
  }, []);
  return <div className="toasts">{items.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>;
}

// ── Tải dữ liệu, có thể tự làm mới ────────────────────────────
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[], pollMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fnRef = useRef(fn); fnRef.current = fn;
  const reload = useCallback(async () => {
    try { setData(await fnRef.current()); setError(null); }
    catch (e: any) { setError(e.message || 'Lỗi'); }
  }, []);
  useEffect(() => {
    let alive = true;
    void reload();
    if (!pollMs) return;
    const t = setInterval(() => { if (alive && document.visibilityState === 'visible') void reload(); }, pollMs);
    return () => { alive = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error, reload, setData };
}

export function Btn(p: { children: ReactNode; onClick?: () => unknown | Promise<unknown>; kind?: 'primary' | 'ghost' | 'danger' | 'soft' | 'big'; disabled?: boolean; title?: string; type?: 'button' | 'submit'; className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type={p.type || 'button'} title={p.title} aria-label={p.title} className={`btn ${p.kind || 'primary'} ${p.className || ''}`} disabled={p.disabled || busy}
      onClick={async () => {
        if (!p.onClick) return;
        setBusy(true);
        try { await p.onClick(); } catch (e: any) { toast(e.message || 'Có lỗi', 'err'); } finally { setBusy(false); }
      }}>
      {busy ? '⏳ ' : ''}{p.children}
    </button>
  );
}

export function Modal(p: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onClose(); };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [p]);
  return (
    <div className="modal-bg" onClick={p.onClose}>
      <div className={`modal ${p.wide ? 'wide' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={p.title}>
        <div className="modal-head"><h3>{p.title}</h3><button className="x" onClick={p.onClose} aria-label="Đóng">✕</button></div>
        {p.children}
      </div>
    </div>
  );
}

/** Hỏi lại trước khi làm việc khó lùi. */
export function Hoi({ title, nut, onYes, onClose, children, khong = 'Để sau', nguyHiem }: { title: string; nut: string; onYes: () => unknown | Promise<unknown>; onClose: () => void; children: ReactNode; khong?: string; nguyHiem?: boolean }) {
  return <Modal title={title} onClose={onClose}>{children}<div className="row lop-hoi"><Btn kind="ghost" onClick={onClose}>{khong}</Btn><Btn kind={nguyHiem ? 'danger' : 'primary'} onClick={onYes}>{nut}</Btn></div></Modal>;
}

export function Loading({ text = 'Đang tải…' }: { text?: string }) {
  return <div className="loading"><span className="bounce">🦉</span> {text}</div>;
}
export function ErrorBox({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return <div className="card err-box"><p>⚠️ {text}</p>{onRetry && <Btn kind="soft" onClick={onRetry}>Thử lại</Btn>}</div>;
}

/** Cả trang không tải được: nói rõ và cho lối đi tiếp. */
export function ErrorPage({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return <div className="lop"><div className="page narrow-page"><ErrorBox text={text} onRetry={onRetry} /><button type="button" className="link" onClick={() => go('/gv')}>← Về trang chính</button></div></div>;
}

// Đồng hồ đếm ngược theo giờ máy chủ
export function Countdown({ endsAt, serverNow }: { endsAt: string | null; serverNow: string }) {
  const skew = useRef(0);
  useEffect(() => { skew.current = new Date(serverNow).getTime() - Date.now(); }, [serverNow]);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  if (!endsAt) return null;
  const left = Math.max(0, Math.round((new Date(endsAt).getTime() - (Date.now() + skew.current)) / 1000));
  const mm = Math.floor(left / 60), ss = left % 60;
  return <span className={`timer ${left < 60 ? 'hurry' : ''}`}>⏱️ {mm}:{String(ss).padStart(2, '0')}</span>;
}

export const SCORING_LABEL: Record<string, { icon: string; name: string; hint: string }> = {
  individual: { icon: '👤', name: 'Cá nhân', hint: 'Mỗi bạn tự làm, tự được điểm' },
  group_equal: { icon: '👥', name: 'Cả nhóm cùng điểm', hint: 'Nhóm làm chung, ai nộp cũng được, mọi bạn nhận cùng điểm' },
  group_leader_tag: { icon: '👑', name: 'Nhóm trưởng gắn tên', hint: 'Nhóm trưởng nộp và chọn bạn đã làm; chỉ bạn được chọn nhận điểm' },
};
export const TYPE_LABEL: Record<string, string> = { quiz: '🔘 Trắc nghiệm', short_answer: '✍️ Tự luận ngắn', practice: '✅ Thực hành (các bước)', photo: '📷 Chụp ảnh sản phẩm' };
export const DEFAULT_SCORING: Record<string, string> = { quiz: 'individual', short_answer: 'individual', practice: 'group_equal', photo: 'group_equal' };

// Nén ảnh ở trình duyệt trước khi gửi (≈ 1000px, JPEG)
export async function compressImage(file: File, maxSide = 1000, quality = 0.7): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
    const k = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    let q = quality, out = c.toDataURL('image/jpeg', q);
    while (out.length > 850_000 && q > 0.3) { q -= 0.15; out = c.toDataURL('image/jpeg', q); }
    return out;
  } finally { URL.revokeObjectURL(url); }
}

export function downloadFile(name: string, blob: Blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

// ── Đăng nhập bằng tài khoản OPEN-EDU ─────────────────────────
// GócHọc không hỏi mật khẩu: chuyển sang OPEN-EDU, OPEN-EDU hỏi đăng nhập rồi mở GócHọc qua LTI.
let cfgCache: Promise<{ openeduLoginUrl: string | null; selfRegister: boolean }> | null = null;
export function useAppConfig() {
  const [cfg, setCfg] = useState<{ openeduLoginUrl: string | null; selfRegister: boolean } | null>(null);
  useEffect(() => {
    cfgCache ??= fetch('/api/config').then((r) => r.json()).catch(() => ({ openeduLoginUrl: null, selfRegister: false }));
    void cfgCache.then(setCfg);
  }, []);
  return cfg;
}
export function goOpenEdu(url: string) {
  try { (window.top || window).location.href = url; } catch { window.location.href = url; }
}
export function OpenEduButton({ url, label = 'Đăng nhập bằng OPEN-EDU' }: { url: string; label?: string }) {
  return (
    <button type="button" className="btn big openedu-btn" onClick={() => goOpenEdu(url)}>
      🔑 {label}
    </button>
  );
}
