// Thử hàng đợi nộp bài khi mất mạng (src/api.ts), không cần CSDL.
// Chạy: npx tsx tests/hang-doi.ts
import assert from 'node:assert/strict';

const mem = new Map<string, string>();
const fakeStore = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k) };
const def = (k: string, v: unknown) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
def('localStorage', fakeStore); def('sessionStorage', fakeStore); def('navigator', { onLine: true, userAgent: 'test' });
def('window', { addEventListener() {}, localStorage: fakeStore, sessionStorage: fakeStore }); def('location', { hash: '', href: 'http://x/' });

type Sent = { body: any; auth: string };
let sent: Sent[] = [], reply: (x: Sent) => { status: number; body?: any } | 'mat-mang' | Promise<{ status: number; body?: any }> = () => ({ status: 200 });
def('fetch', async (_: string, o: any) => {
  const x = { body: o.body ? JSON.parse(o.body) : null, auth: String(new Headers(o.headers).get('authorization') || '').replace('Bearer ', '') };
  sent.push(x);
  const r = await reply(x);
  if (r === 'mat-mang') throw new TypeError('Failed to fetch');
  return new Response(JSON.stringify(r.body ?? { ok: true }), { status: r.status, headers: { 'content-type': 'application/json' } });
});

const q = await import('../src/api');
const tok = (o: any) => `h.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, ...o })).toString('base64url')}.${Math.random().toString(36).slice(2)}`;
const P = '/api/me/submit';
let pass = 0, fail = 0;
async function t(name: string, fn: () => Promise<void>) {
  mem.clear(); sent = []; reply = () => ({ status: 200 });
  q.setToken('s', tok({ k: 'g', grp: 'N1', ses: 'S1' }));
  try { await fn(); pass++; console.log('  ✔', name); } catch (e: any) { fail++; console.log('  ✘', name, '→', e.message); }
}
const offline = async (id: string) => { reply = () => 'mat-mang'; assert.equal((await q.submitWithQueue(P, { client_id: id })).queued, true); sent = []; };

await t('Mất mạng → lưu lại, có mạng → gửi đúng 1 lần', async () => {
  await offline('a'); assert.equal(q.queueSize(), 1);
  reply = () => ({ status: 200 }); assert.equal(await q.flushQueue(), 1);
  assert.equal(sent.length, 1); assert.equal(q.queueSize(), 0);
});
await t('Máy chủ lỗi 500/503/429 lúc nộp → giữ bài, không báo mất', async () => {
  for (const s of [500, 503, 429]) { reply = () => ({ status: s, body: { error: 'x' } }); assert.equal((await q.submitWithQueue(P, { client_id: 'e' + s })).queued, true); }
  assert.equal(q.queueSize(), 3);
  assert.equal(await q.flushQueue(), 0); assert.equal(q.queueSize(), 0 + 3, 'gửi lại lỗi tạm thời vẫn phải còn bài');
});
await t('Máy chủ từ chối khi gửi lại → bài vẫn còn trên máy, có lí do, gửi lại được', async () => {
  await offline('a'); reply = () => ({ status: 400, body: { error: 'Phiên đã kết thúc.' } });
  await q.flushQueue();
  assert.equal(q.failedQueue().length, 1); assert.equal(q.failedQueue()[0].failed, 'Phiên đã kết thúc.');
  reply = () => ({ status: 200 }); await q.retryFailed(); assert.equal(q.failedQueue().length, 0); assert.equal(q.queueSize(), 0);
});
await t('Bài nộp thêm trong lúc đang gửi hàng đợi không bị xoá mất', async () => {
  await offline('a');
  let mo!: () => void; const cho = new Promise<void>((r) => { mo = r; });
  reply = (async (x: Sent) => { if (x.body.client_id === 'a') { await cho; return { status: 200 }; } return { status: 503, body: { error: 'bận' } }; }) as any;
  const f = q.flushQueue(); await q.submitWithQueue(P, { client_id: 'b' }); mo(); await f;
  assert.deepEqual(JSON.parse(mem.get('gochoc_queue')!).map((x: any) => x.id), ['b']);
});
await t('Máy đã vào phiên khác → bài cũ gửi bằng mã của phiên cũ', async () => {
  const cu = q.getToken('s'); await offline('a');
  q.setToken('s', tok({ k: 'g', grp: 'N9', ses: 'S2' })); const moi = q.getToken('s');
  reply = (x) => (x.auth === cu ? { status: 200 } : { status: 400 }); assert.equal(await q.flushQueue(), 1);
  assert.equal(q.getToken('s'), moi);
});
await t('Mã cũ hết hạn, vẫn đúng nhóm → dùng mã mới; nhóm khác → KHÔNG gửi nhầm', async () => {
  await offline('a'); q.setToken('s', tok({ k: 'g', grp: 'N1', ses: 'S1' })); const moi = q.getToken('s');
  reply = (x) => (x.auth === moi ? { status: 200 } : { status: 401, body: { error: 'hết hạn' } });
  assert.equal(await q.flushQueue(), 1);
  await offline('b'); q.setToken('s', tok({ k: 'g', grp: 'N2', ses: 'S1' })); const khac = q.getToken('s');
  reply = (x) => (x.auth === khac ? { status: 200 } : { status: 401, body: { error: 'hết hạn' } });
  assert.equal(await q.flushQueue(), 0); assert.equal(q.failedQueue().length, 1); assert.ok(sent.every((x) => x.auth !== khac)); assert.equal(q.getToken('s'), khac);
});
await t('Bài lưu từ bản cũ (chưa có mã riêng) vẫn gửi được', async () => {
  mem.set('gochoc_queue', JSON.stringify([{ path: P, body: { client_id: 'cu1' }, at: 1 }, { path: P, body: {}, at: 2 }]));
  assert.equal(await q.flushQueue(), 2); assert.equal(q.queueSize(), 0);
});
await t('Máy hết chỗ lưu → báo rõ để em giữ bài, không báo "đã lưu"', async () => {
  const s = fakeStore.setItem; fakeStore.setItem = (k, v) => { if (k === 'gochoc_queue') throw new Error('Quota'); s(k, v); };
  reply = () => 'mat-mang';
  try { await assert.rejects(q.submitWithQueue(P, { client_id: 'z' }), /hết chỗ/); } finally { fakeStore.setItem = s; }
});
console.log(`\nKẾT QUẢ: ${pass}/${pass + fail}`);
process.exit(fail ? 1 : 0);
