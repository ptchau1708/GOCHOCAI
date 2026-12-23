// Thử kết nối CSDL bị "chết" khi máy chủ Vercel ngủ giữa hai lượt gọi: app phải tự nối lại, không treo.
// Chạy: DATABASE_URL=postgres://... npx tsx tests/ket-noi.ts   (CSDL thử nghiệm)
import net from 'node:net';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';

// Trạm trung gian giả: "cắt ngầm" kết nối đang mở = nuốt hết dữ liệu, không báo đóng (giống thật)
const real = new URL(process.env.DATABASE_URL!);
type Link = { dead: boolean };
const links = new Set<Link>();
let deadNew = false;
const proxy = net.createServer((c) => {
  const l: Link = { dead: deadNew }; links.add(l);
  const up = net.connect(Number(real.port), real.hostname);
  c.on('data', (d) => { if (!l.dead) up.write(d); }); up.on('data', (d) => { if (!l.dead) c.write(d); });
  const close = () => { c.destroy(); up.destroy(); links.delete(l); };
  c.on('error', close); up.on('error', close); c.on('close', close); up.on('close', close);
}).listen(54999);
const killAll = () => { for (const l of links) l.dead = true; };

process.env.DATABASE_URL = Object.assign(new URL(real), { host: '127.0.0.1:54999' }).toString();
process.env.APP_SECRET = 'thu-ket-noi-thu-ket-noi-thu-ket-noi-xyz';
process.env.DB_REQUEST_TIMEOUT_MS = '4000';
const { handle } = await import('../server/handler.js');
const app = createServer((q, s) => void handle(q as any, s)).listen(5191);
const call = async () => {
  const t = Date.now();
  try {
    const r = await fetch('http://localhost:5191/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"code":"0000"}', signal: AbortSignal.timeout(9000) });
    return { s: r.status, ms: Date.now() - t };
  } catch { return { s: 0, ms: Date.now() - t }; }
};
const wave = () => Promise.all(Array.from({ length: 8 }, call));
let fail = 0;
const t = async (name: string, f: () => Promise<void>) => { try { await f(); console.log('  ✔', name); } catch (e: any) { fail++; console.log('  ✘', name, '→', e.message); } };

await t('Bình thường: 8 máy cùng gọi', async () => { for (const r of await wave()) assert.equal(r.s, 404); });
await t('Máy chủ ngủ, kết nối cũ chết ngầm → 8 máy cùng gọi vẫn được trả lời ngay', async () => {
  killAll(); await new Promise((r) => setTimeout(r, 6000));
  const w = await wave(); assert.deepEqual(w.map((r) => r.s), Array(8).fill(404)); assert.ok(Math.max(...w.map((r) => r.ms)) < 2000);
});
await t('Kết nối chết giữa chừng → trả 503 trong hạn (HS giữ bài để gửi lại), lượt sau chạy bình thường', async () => {
  await wave(); killAll();
  const w = await wave(); assert.ok(w.every((r) => r.s === 503 && r.ms < 6000), JSON.stringify(w));
  for (const r of await wave()) assert.equal(r.s, 404);
});
console.log(fail ? `CÓ ${fail} LỖI` : 'ĐẠT 3/3');
app.close(); proxy.close(); process.exit(fail ? 1 : 0);
