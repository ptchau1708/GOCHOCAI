// Tạo mã QR ngay trong app (không gửi mã lớp cho trang web nào khác, không cần thêm thư viện).
// Chế độ chữ (byte), mức sửa lỗi M, đủ cho địa chỉ dài tới 213 kí tự. tests/qr.ts đối chiếu với một bộ mã khác.
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], KHOI = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

const tongMa = (v: number) => {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
  return Math.floor(r / 8);
};
const nhan = (x: number, y: number) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
function maSuaLoi(du: number[], n: number) {
  const he = Array(n).fill(0); he[n - 1] = 1; let goc = 1;
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { he[j] = nhan(he[j], goc); if (j + 1 < n) he[j] ^= he[j + 1]; } goc = nhan(goc, 2); }
  const r = Array(n).fill(0);
  for (const b of du) { const f = b ^ r.shift(); r.push(0); he.forEach((c, i) => { r[i] ^= nhan(c, f); }); }
  return r;
}

/** Bảng ô vuông của mã QR: true = ô đen. `chonMat` chỉ dùng khi kiểm thử. */
export function taoQr(chu: string, chonMat?: number): boolean[][] {
  const byte = [...new TextEncoder().encode(chu)];
  let v = 1;
  const sucChua = (x: number) => tongMa(x) - ECC[x] * KHOI[x];
  while (v <= 10 && 4 + (v < 10 ? 8 : 16) + byte.length * 8 > sucChua(v) * 8) v++;
  if (v > 10) throw new Error('Địa chỉ quá dài để tạo mã QR.');

  // 1. Dữ liệu → các mã 8 bit, chia khối, thêm mã sửa lỗi, xen kẽ
  const bit: number[] = [], them = (x: number, n: number) => { for (let i = n - 1; i >= 0; i--) bit.push((x >>> i) & 1); };
  them(4, 4); them(byte.length, v < 10 ? 8 : 16); byte.forEach((b) => them(b, 8));
  const dai = sucChua(v) * 8; them(0, Math.min(4, dai - bit.length)); them(0, (8 - (bit.length % 8)) % 8);
  for (let p = 0xec; bit.length < dai; p ^= 0xec ^ 0x11) them(p, 8);
  const ma: number[] = []; for (let i = 0; i < bit.length; i += 8) ma.push(parseInt(bit.slice(i, i + 8).join(''), 2));
  const nk = KHOI[v], ng = nk - (tongMa(v) % nk), daiNgan = Math.floor(tongMa(v) / nk), khoi: number[][] = [];
  for (let i = 0, k = 0; i < nk; i++) {
    const d = ma.slice(k, (k += daiNgan - ECC[v] + (i < ng ? 0 : 1))), e = maSuaLoi(d, ECC[v]);
    if (i < ng) d.push(-1);
    khoi.push([...d, ...e]);
  }
  const ra: number[] = []; for (let i = 0; i < khoi[0].length; i++) for (const k of khoi) if (k[i] >= 0) ra.push(k[i]);

  // 2. Các hoa văn cố định
  const n = v * 4 + 17, o: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false)), giu: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  const dat = (x: number, y: number, d: boolean) => { o[y][x] = d; giu[y][x] = true; };
  for (let i = 0; i < n; i++) { dat(6, i, i % 2 === 0); dat(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < n && y >= 0 && y < n) dat(x, y, d !== 2 && d !== 4);
  }
  const canh: number[] = []; if (v > 1) { const sl = Math.floor(v / 7) + 2, b = Math.ceil((v * 4 + 4) / (sl * 2 - 2)) * 2; for (let i = 0, p = n - 7; i < sl - 1; i++, p -= b) canh.unshift(p); canh.unshift(6); }
  canh.forEach((cx, i) => canh.forEach((cy, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === canh.length - 1) || (i === canh.length - 1 && j === 0)) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) dat(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const dinhDang = (m: number) => {
    let r = m; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((m << 10) | r) ^ 0x5412, g = (i: number) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) dat(8, i, g(i));
    dat(8, 7, g(6)); dat(8, 8, g(7)); dat(7, 8, g(8));
    for (let i = 9; i < 15; i++) dat(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) dat(n - 1 - i, 8, g(i));
    for (let i = 8; i < 15; i++) dat(8, n - 15 + i, g(i));
    dat(8, n - 8, true);
  };
  dinhDang(0);
  if (v >= 7) {
    let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const d = ((b >>> i) & 1) === 1, x = n - 11 + (i % 3), y = Math.floor(i / 3); dat(x, y, d); dat(y, x, d); }
  }

  // 3. Rải dữ liệu theo đường dích dắc
  let i = 0;
  for (let p = n - 1; p >= 1; p -= 2) {
    if (p === 6) p = 5;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = p - j, y = ((p + 1) & 2) === 0 ? n - 1 - k : k;
      if (!giu[y][x] && i < ra.length * 8) { o[y][x] = ((ra[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
    }
  }

  // 4. Chọn mặt nạ dễ quét nhất
  const MAT = [(x: number, y: number) => (x + y) % 2, (_: number, y: number) => y % 2, (x: number) => x % 3, (x: number, y: number) => (x + y) % 3,
    (x: number, y: number) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x: number, y: number) => ((x * y) % 2) + ((x * y) % 3),
    (x: number, y: number) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x: number, y: number) => (((x + y) % 2) + ((x * y) % 3)) % 2];
  const phu = (m: number) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!giu[y][x] && MAT[m](x, y) === 0) o[y][x] = !o[y][x]; };
  let tot = chonMat ?? 0;
  if (chonMat === undefined) { let min = Infinity; for (let m = 0; m < 8; m++) { phu(m); dinhDang(m); const d = diemXau(o); if (d < min) { min = d; tot = m; } phu(m); } }
  phu(tot); dinhDang(tot);
  return o;
}

function diemXau(o: boolean[][]) {
  const n = o.length; let r = 0, den = 0;
  for (const doc of [false, true]) for (let a = 0; a < n; a++) {
    let s = '', dai = 0;
    for (let b = 0; b < n; b++) { const c = doc ? o[b][a] : o[a][b]; if (b && (s[b - 1] === '1') === c) { dai++; if (dai === 5) r += 3; else if (dai > 5) r++; } else dai = 1; s += c ? '1' : '0'; }
    for (const m of ['10111010000', '00001011101']) for (let k = s.indexOf(m); k >= 0; k = s.indexOf(m, k + 1)) r += 40;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (o[y][x]) den++; if (x && y && o[y][x] === o[y - 1][x] && o[y][x] === o[y][x - 1] && o[y][x] === o[y - 1][x - 1]) r += 3; }
  return r + Math.floor(Math.abs(den * 20 - n * n * 10) / (n * n)) * 10;
}

/** Đường vẽ SVG (mỗi ô 1×1, chừa lề trắng 4 ô để máy ảnh nhận ra). */
export function duongQr(o: boolean[][]) {
  return { canh: o.length + 8, d: o.flatMap((h, y) => h.map((c, x) => (c ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('') };
}
