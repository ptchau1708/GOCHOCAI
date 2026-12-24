// Đối chiếu mã QR của app với bộ mã qrcode-terminal đi kèm npm (một chương trình khác hẳn), từng ô một. Không cần CSDL.
// Chạy: npx tsx tests/qr.ts
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { taoQr } from '../src/teacher/qr';

const goc = [process.env.QR_THAM_CHIEU, join(dirname(process.execPath), 'node_modules/npm/node_modules/qrcode-terminal'), join(dirname(process.execPath), '../lib/node_modules/npm/node_modules/qrcode-terminal')].find((p) => p && existsSync(p));
if (!goc) { console.log('BỎ QUA: không thấy qrcode-terminal đi kèm npm để đối chiếu.'); process.exit(0); }
const req = createRequire(import.meta.url), QR = req(join(goc, 'vendor/QRCode')), M = req(join(goc, 'vendor/QRCode/QRErrorCorrectLevel')).M;
let so = 0;
for (const chu of ['a', 'https://gochocai.vercel.app/#/vao/0000', 'https://gochocai.vercel.app/#/vao/9999', 'http://localhost:5190/#/vao/4821', ...[14, 15, 26, 27, 42, 43, 62, 63, 84, 85, 106, 107, 122, 123, 152, 153, 180, 181, 213].map((n) => 'https://x.vn/'.padEnd(n, 'aB3-/').slice(0, n))]) {
  const kieu = Math.ceil((taoQr(chu, 0).length - 17) / 4), q = new QR(kieu, M); q.addData(chu); q.typeNumber = kieu;
  for (let m = 0; m < 8; m++) { q.makeImpl(false, m); assert.deepEqual(taoQr(chu, m), q.modules.map((h: any[]) => h.map(Boolean)), `${chu.length} kí tự, mặt nạ ${m}`); so++; }
}
assert.throws(() => taoQr('x'.repeat(214)));
console.log(`Mã QR: ${so}/${so} bảng trùng khớp từng ô`);
