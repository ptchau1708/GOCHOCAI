// Gọi API + giữ mã phiên + hàng đợi khi mất mạng
type Kind = 't' | 's' | 'o';
const KEYS: Record<Kind, string> = { t: 'gochoc_t', s: 'gochoc_s', o: 'gochoc_o' };
const mem: Record<string, string> = {};

function store() {
  try { const k = '__t'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch { return null; }
}
export function getToken(k: Kind): string | null { const s = store(); return (s ? s.getItem(KEYS[k]) : null) || mem[KEYS[k]] || null; }
export function setToken(k: Kind, v: string | null) {
  const s = store();
  if (v) { mem[KEYS[k]] = v; s?.setItem(KEYS[k], v); } else { delete mem[KEYS[k]]; s?.removeItem(KEYS[k]); }
}
export function decodeToken(t: string): any {
  try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; }
}

export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function api<T = any>(path: string, opts: { as?: Kind; method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const token = opts.as ? getToken(opts.as) : null;
  let r: Response;
  try {
    r = await fetch(path, {
      method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });
  } catch {
    throw new ApiError(0, 'Mất kết nối mạng.');
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && opts.as) setToken(opts.as, null);
    throw new ApiError(r.status, j.error || `Lỗi ${r.status}`);
  }
  return j as T;
}

// ── Hàng đợi nộp bài khi mất mạng (offline-first) ─────────────
const QKEY = 'gochoc_queue';
type Queued = { path: string; body: any; at: number };
const readQ = (): Queued[] => { try { return JSON.parse(store()?.getItem(QKEY) || '[]'); } catch { return []; } };
const writeQ = (q: Queued[]) => { try { store()?.setItem(QKEY, JSON.stringify(q)); } catch { /* đầy bộ nhớ */ } };
export const queueSize = () => readQ().length;

export async function submitWithQueue(path: string, body: any) {
  try {
    return { queued: false, data: await api(path, { as: 's', body }) };
  } catch (e) {
    if (e instanceof ApiError && e.status === 0) {
      writeQ([...readQ(), { path, body, at: Date.now() }]);
      return { queued: true, data: null };
    }
    throw e;
  }
}

let flushing = false;
export async function flushQueue() {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let sent = 0;
  try {
    let q = readQ();
    while (q.length) {
      try { await api(q[0].path, { as: 's', body: q[0].body }); }
      catch (e) { if (e instanceof ApiError && e.status === 0) break; /* lỗi khác: bỏ bài hỏng */ }
      q = q.slice(1); writeQ(q); sent++;
    }
  } finally { flushing = false; }
  return sent;
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void flushQueue(); });
  setInterval(() => { if (readQ().length) void flushQueue(); }, 15000);
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
export function deviceId() {
  const s = store();
  let d = s?.getItem('gochoc_device') || mem.device;
  if (!d) { d = uid(); mem.device = d; s?.setItem('gochoc_device', d); }
  return d;
}
