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

export async function api<T = any>(path: string, opts: { as?: Kind; method?: string; body?: unknown; signal?: AbortSignal; token?: string } = {}): Promise<T> {
  const token = opts.token || (opts.as ? getToken(opts.as) : null);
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
    if (r.status === 401 && opts.as && !opts.token) setToken(opts.as, null);
    throw new ApiError(r.status, j.error || `Lỗi ${r.status}`);
  }
  return j as T;
}

// ── Hàng đợi nộp bài khi mất mạng (offline-first) ─────────────
// Mỗi bài giữ mã phiên lúc bấm Nộp: máy đã chuyển sang phiên khác thì bài cũ vẫn về đúng phiên của nó.
// Bài chỉ rời máy khi máy chủ đã nhận, hoặc khi em tự bấm "Bỏ".
const QKEY = 'gochoc_queue';
export type Queued = { id: string; path: string; body: any; at: number; token: string | null; tries: number; failed?: string };
let memQ: Queued[] = [];   // trình duyệt chặn bộ nhớ (vd. khung trên Safari): giữ tạm trong trang
const readQ = (): Queued[] => {
  const s = store();
  if (!s) return memQ;
  try {
    const q = JSON.parse(s.getItem(QKEY) || '[]');
    // bài lưu từ bản cũ chưa có id/token
    return q.map((x: any, i: number) => ({ tries: 0, token: null, ...x, id: x.id || x.body?.client_id || `cu-${x.at}-${i}` }));
  } catch { return []; }
};
const writeQ = (q: Queued[]): boolean => {
  const s = store();
  if (!s) { memQ = q; return true; }
  try { s.setItem(QKEY, JSON.stringify(q)); return true; } catch { return false; }
};
export const queueSize = () => readQ().filter((x) => !x.failed).length;
/** Bài của nhiệm vụ này còn nằm trên máy chờ gửi. `sid` trống = của bất kì bạn nào (việc nhóm). */
export const isQueued = (taskId: string, sid?: string | null) => readQ().some((x) => !x.failed && x.body?.task_id === taskId && (!sid || x.body.student_id === sid));
export const failedQueue = () => readQ().filter((x) => x.failed);
export const retryFailed = () => { writeQ(readQ().map((x) => ({ ...x, failed: undefined, tries: 0 }))); return flushQueue(); };
export const dropFailed = () => { writeQ(readQ().filter((x) => !x.failed)); };

// Lỗi tạm thời (mất mạng, máy chủ bận) → giữ bài để gửi lại
const isTemporary = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500);

export async function submitWithQueue(path: string, body: any) {
  try {
    return { queued: false, data: await api(path, { as: 's', body }) };
  } catch (e) {
    if (!isTemporary(e)) throw e;
    const item: Queued = { id: body.client_id || uid(), path, body, at: Date.now(), token: getToken('s'), tries: 0 };
    if (!writeQ([...readQ(), item])) throw new Error('Chưa gửi được và máy đã hết chỗ lưu. Em giữ nguyên bài, có mạng thì bấm Nộp lại nhé.');
    return { queued: true, data: null };
  }
}

async function sendQueued(x: Queued) {
  const cur = getToken('s');
  try { return await api(x.path, { as: 's', body: x.body, token: x.token || undefined }); }
  catch (e) {
    // Mã cũ hết hạn hoặc máy nhóm đã đặt lại: dùng mã hiện tại nếu vẫn đúng phiên và đúng người
    const o = x.token && decodeToken(x.token), n = cur && decodeToken(cur);
    const same = o && n && cur !== x.token && o.ses === n.ses && o.k === n.k && (o.k === 'g' ? o.grp === n.grp : o.sub === n.sub);
    if (e instanceof ApiError && e.status === 401 && same) return api(x.path, { as: 's', body: x.body, token: cur });
    throw e;
  }
}

let flushing = false;
export async function flushQueue() {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let sent = 0;
  // Đọc lại hàng đợi trước mỗi lần ghi: trong lúc gửi, em có thể vừa nộp thêm bài khác
  const update = (id: string, f: (x: Queued) => Queued | null) => writeQ(readQ().flatMap((x) => { if (x.id !== id) return [x]; const y = f(x); return y ? [y] : []; }));
  try {
    for (const x of readQ().filter((q) => !q.failed)) {
      try { await sendQueued(x); update(x.id, () => null); sent++; }
      catch (e: any) {
        if (e instanceof ApiError && e.status === 0) break;
        if (isTemporary(e) && x.tries < 40) update(x.id, (q) => ({ ...q, tries: q.tries + 1 }));
        else update(x.id, (q) => ({ ...q, failed: e.message || 'Lỗi' }));
      }
    }
  } finally { flushing = false; }
  return sent;
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void flushQueue(); });
  setInterval(() => { if (queueSize()) void flushQueue(); }, 15000);
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
export function deviceId() {
  const s = store();
  let d = s?.getItem('gochoc_device') || mem.device;
  if (!d) { d = uid(); mem.device = d; s?.setItem('gochoc_device', d); }
  return d;
}
