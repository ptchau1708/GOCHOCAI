// Đọc tệp Word (.docx) ngay trên trình duyệt: không thư viện ngoài, tệp không rời máy thầy/cô.
// .docx là tệp zip chứa XML. Lấy chữ, chữ đậm/gạch chân/màu (để nhận đáp án), số thứ tự tự động, bảng, phân số.

export const DAM = 1, GACH = 2, MAU = 4, NEN = 8;
/** Một đoạn văn. m[i] = định dạng của kí tự thứ i (cộng các số trên). */
export interface Doan { t: string; m: number[]; tieuDe: boolean }
export type Muc = { p: Doan } | { bang: string[][] };
export interface TepWord { muc: Muc[]; soAnh: number }

const MAX_FILE = 20 * 1024 * 1024, MAX_XML = 30 * 1024 * 1024;

// ── Mở zip ────────────────────────────────────────────────────
async function giaiNen(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('Trình duyệt này quá cũ, chưa đọc được tệp Word. Thầy/cô cập nhật hoặc dùng Chrome, Edge nhé.');
  const rd = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: Uint8Array[] = []; let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.length;
    if (n > MAX_XML) { void rd.cancel(); throw new Error('Tệp Word quá lớn.'); }
    parts.push(value);
  }
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export async function moZip(buf: ArrayBuffer): Promise<(name: string) => Promise<string | null>> {
  const b = new Uint8Array(buf), v = new DataView(buf);
  if (b.length < 22) throw new Error('Tệp trống hoặc bị hỏng.');
  if (v.getUint32(0) === 0xd0cf11e0) throw new Error('Đây là tệp Word đời cũ (.doc) hoặc tệp có mật khẩu. Thầy/cô mở bằng Word, bỏ mật khẩu nếu có, chọn Lưu thành (Save As) → Word Document (.docx) rồi tải lên lại nhé.');
  let e = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65558); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Đây không phải tệp Word (.docx), hoặc tệp bị hỏng.');
  const files = new Map<string, { at: number; size: number; how: number }>();
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0 && p + 46 <= b.length && v.getUint32(p, true) === 0x02014b50; i--) {
    const nl = v.getUint16(p + 28, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/');
    files.set(name, { at: v.getUint32(p + 42, true), size: v.getUint32(p + 20, true), how: v.getUint16(p + 10, true) });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (name) => {
    const f = files.get(name);
    if (!f) return null;
    const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
    const raw = b.subarray(s, s + f.size);
    return new TextDecoder().decode(f.how === 0 ? raw : await giaiNen(raw));
  };
}

// ── Đọc XML (đủ dùng cho Word, chạy được cả khi kiểm thử ngoài trình duyệt) ──
interface Nut { n: string; a: Record<string, string>; c: Nut[]; t: string }
const giaiMa = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, x: string) => {
  if (x[0] === '#') { const k = x[1].toLowerCase() === 'x' ? parseInt(x.slice(2), 16) : +x.slice(1); return k > 0 && k <= 0x10ffff ? String.fromCodePoint(k) : ''; }
  return ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" } as Record<string, string>)[x] ?? m;
});
function docXml(s: string): Nut {
  const root: Nut = { n: '', a: {}, c: [], t: '' }; const st = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (let m; (m = re.exec(s));) {
    const top = st[st.length - 1];
    if (m[1] !== undefined) top.t += m[1];
    else if (m[6] !== undefined) top.t += giaiMa(m[6]);
    else if (m[3]) {
      if (m[2]) { if (st.length > 1) st.pop(); continue; }
      const a: Record<string, string> = {};
      for (const x of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[x[1]] = giaiMa(x[2] ?? x[3] ?? '');
      const k: Nut = { n: m[3], a, c: [], t: '' };
      top.c.push(k); if (!m[5]) st.push(k);
    }
  }
  return root;
}
const con = (x: Nut | undefined, n: string) => x?.c.find((k) => k.n === n);
const val = (x: Nut | undefined) => x?.a['w:val'];
const bat = (x: Nut | undefined) => !!x && !['0', 'false', 'off', 'none'].includes(val(x) ?? '');
function timHet(x: Nut, n: string, out: Nut[] = []): Nut[] { for (const k of x.c) { if (k.n === n) out.push(k); timHet(k, n, out); } return out; }

// ── Công thức toán của Word → chữ thường: 3/4, x², √2 ─────────
const MU: Record<string, string> = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
function toan(x: Nut): string {
  const f = (n: string) => { const k = con(x, n); return k ? toanCon(k) : ''; };
  const boc = (s: string) => (/^[\p{L}\d.,]+$/u.test(s) ? s : `(${s})`);
  const mu = (s: string) => (/^\d+$/.test(s) ? [...s].map((c) => MU[c]).join('') : `^${boc(s)}`);
  switch (x.n) {
    case 'm:t': return x.t;
    case 'm:f': {
      const tu = boc(f('m:num'));
      return `${tu}/${boc(f('m:den'))}`;
    }
    case 'm:sSup': return f('m:e') + mu(f('m:sup'));
    case 'm:sSub': return f('m:e') + '_' + boc(f('m:sub'));
    case 'm:sSubSup': return f('m:e') + '_' + boc(f('m:sub')) + mu(f('m:sup'));
    case 'm:rad': { const d = f('m:deg'); return (d && d !== '2' ? mu(d) : '') + '√' + boc(f('m:e')); }
    case 'm:d': {
      const pr = con(x, 'm:dPr');
      return (con(pr, 'm:begChr')?.a['m:val'] ?? '(') + x.c.filter((k) => k.n === 'm:e').map(toanCon).join('; ') + (con(pr, 'm:endChr')?.a['m:val'] ?? ')');
    }
    default: return /Pr$/.test(x.n) ? '' : toanCon(x);
  }
}
function toanCon(x: Nut): string {
  // Hỗn số: 1 đứng liền phân số 3/4 → "1 3/4", không dính thành "13/4"
  let s = '';
  for (const k of x.c) { const y = toan(k); s += (k.n === 'm:f' && /\d$/.test(s) ? ' ' : '') + y; }
  return s;
}

// ── Số thứ tự tự động (1. 2. 3. / A. B. C.) không nằm trong chữ, phải tự tính ──
const laMa = (n: number) => { let s = ''; for (const [k, v] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as [number, string][]) while (n >= k) { s += v; n -= k; } return s; };
const chu = (n: number) => String.fromCharCode(65 + ((n - 1) % 26));
const soTheo: Record<string, (n: number) => string> = {
  upperLetter: chu, lowerLetter: (n) => chu(n).toLowerCase(), upperRoman: laMa, lowerRoman: (n) => laMa(n).toLowerCase(), decimalZero: (n) => String(n).padStart(2, '0'),
};
interface Cap { fmt: string; text: string; start: number }
function docSo(xml: string | null) {
  const abs = new Map<string, Cap[]>(), num = new Map<string, { abs: string; cap: Cap[] }>();
  if (xml) {
    const goc = con(docXml(xml), 'w:numbering');
    const capCua = (l: Nut): Cap => ({ fmt: val(con(l, 'w:numFmt')) || 'decimal', text: val(con(l, 'w:lvlText')) ?? '', start: +(val(con(l, 'w:start')) ?? 1) });
    for (const x of goc?.c || []) if (x.n === 'w:abstractNum') {
      const c: Cap[] = []; for (const l of x.c) if (l.n === 'w:lvl') c[+l.a['w:ilvl']] = capCua(l);
      abs.set(x.a['w:abstractNumId'], c);
    }
    for (const x of goc?.c || []) if (x.n === 'w:num') {
      const id = val(con(x, 'w:abstractNumId')) || ''; const c = (abs.get(id) || []).map((k) => (k ? { ...k } : k)); let rieng = false;
      for (const o of x.c) if (o.n === 'w:lvlOverride') {
        const i = +o.a['w:ilvl'], s = val(con(o, 'w:startOverride')), l = con(o, 'w:lvl');
        if (l) c[i] = capCua(l);
        if (s && c[i]) { c[i].start = +s; rieng = true; }
      }
      // Danh sách "đánh số lại từ đầu" có bộ đếm riêng; còn lại dùng chung bộ đếm theo mẫu
      num.set(x.a['w:numId'], { abs: rieng ? `num${x.a['w:numId']}` : id, cap: c });
    }
  }
  const dem = new Map<string, number[]>();
  return (numId: string, lv: number): string => {
    const n = num.get(numId), c = n?.cap[lv];
    if (!n || !c || numId === '0') return '';
    if (c.fmt === 'bullet') return '- ';
    if (c.fmt === 'none') return '';
    const d = dem.get(n.abs) || []; dem.set(n.abs, d);
    d[lv] = d[lv] === undefined ? c.start : d[lv] + 1; d.length = lv + 1;
    const nhan = c.text.replace(/%(\d)/g, (_, k: string) => { const i = +k - 1; const g = d[i] ?? n.cap[i]?.start ?? 1; return (soTheo[n.cap[i]?.fmt] || String)(g); });
    return nhan.trim() ? nhan.trim() + ' ' : '';
  };
}

// ── Đọc cả tệp ────────────────────────────────────────────────
export async function docWord(buf: ArrayBuffer): Promise<TepWord> {
  if (buf.byteLength > MAX_FILE) throw new Error('Tệp lớn hơn 20 MB. Thầy/cô bỏ bớt ảnh rồi thử lại nhé.');
  const lay = await moZip(buf);
  const xml = await lay('word/document.xml');
  if (!xml) throw new Error('Đây không phải tệp Word (.docx).');
  const nhan = docSo(await lay('word/numbering.xml'));
  const kieu = new Map<string, { ten: string; num?: Nut; cha?: string }>();
  for (const s of con(docXml((await lay('word/styles.xml')) || ''), 'w:styles')?.c || []) if (s.n === 'w:style')
    kieu.set(s.a['w:styleId'], { ten: (val(con(s, 'w:name')) || '').toLowerCase(), num: con(con(s, 'w:pPr'), 'w:numPr'), cha: val(con(s, 'w:basedOn')) });

  const muc: Muc[] = []; let soAnh = 0;
  function doan(p: Nut, out: Doan[]) {
    let t = ''; const m: number[] = []; const phu: Doan[] = [];
    const them = (s: string, f: number) => { s = s.normalize('NFC'); t += s; for (let i = 0; i < s.length; i++) m.push(f); };
    const di = (x: Nut, f: number) => {
      for (const k of x.c) switch (k.n) {
        case 'w:r': {
          const r = con(k, 'w:rPr'), mau = (val(con(r, 'w:color')) || '').toLowerCase(), nen = (con(r, 'w:shd')?.a['w:fill'] || 'auto').toLowerCase();
          if (bat(con(r, 'w:vanish'))) break;
          di(k, (bat(con(r, 'w:b')) ? DAM : 0) | (bat(con(r, 'w:u')) ? GACH : 0) | (mau && mau !== 'auto' && mau !== '000000' ? MAU : 0)
            | (bat(con(r, 'w:highlight')) || (nen !== 'auto' && nen !== 'ffffff') ? NEN : 0));
          break;
        }
        case 'w:t': them(k.t, f); break;
        case 'w:tab': case 'w:ptab': them('\t', f); break;
        case 'w:br': case 'w:cr': if (k.a['w:type'] !== 'page') them('\n', f); break;
        case 'w:noBreakHyphen': them('-', f); break;
        case 'm:oMath': { const s = toan(k); them((/\d$/.test(t) && /^[\d(]/.test(s) ? ' ' : '') + s, f); break; }
        case 'w:drawing': case 'w:pict': case 'w:object': {
          const hop = timHet(k, 'w:txbxContent');
          if (hop.length) hop.forEach((h) => khoi(h, (y) => { if ('p' in y) phu.push(y.p); }));
          else soAnh++;
          break;
        }
        case 'mc:AlternateContent': { const c = con(k, 'mc:Choice') || con(k, 'mc:Fallback'); if (c) di(c, f); break; }
        case 'w:del': case 'w:moveFrom': case 'w:pPr': case 'w:rPr': case 'w:instrText': case 'w:delText': break;
        default: di(k, f);
      }
    };
    di(p, 0);
    const pr = con(p, 'w:pPr'); const sid = val(con(pr, 'w:pStyle')) || '';
    let np = con(pr, 'w:numPr');
    for (let s = kieu.get(sid), i = 0; !np && s && i < 8; s = kieu.get(s.cha || ''), i++) np = s.num;
    const dau = np && t.trim() ? nhan(val(con(np, 'w:numId')) || '', +(val(con(np, 'w:ilvl')) ?? 0)) : '';
    if (dau) { t = dau + t; m.unshift(...Array(dau.length).fill(0)); }
    const tieuDe = /^(heading|title|tiêu đề|đầu đề)/.test(kieu.get(sid)?.ten || '');
    // Xuống dòng trong đoạn (Shift+Enter) = dòng mới
    let at = 0;
    for (const dong of t.split('\n')) { out.push({ t: dong, m: m.slice(at, at + dong.length), tieuDe }); at += dong.length + 1; }
    out.push(...phu);
  }
  function khoi(x: Nut, them: (m: Muc) => void) {
    for (const k of x.c) {
      if (k.n === 'w:p') { const o: Doan[] = []; doan(k, o); o.forEach((p) => them({ p })); }
      else if (k.n === 'w:tbl') bangBieu(k, them);
      else if (['w:sdt', 'w:sdtContent', 'w:ins', 'w:moveTo', 'w:smartTag', 'w:customXml'].includes(k.n)) khoi(k, them);
    }
  }
  function bangBieu(tbl: Nut, them: (m: Muc) => void) {
    const hang: Doan[][][] = [];
    for (const r of tbl.c) if (r.n === 'w:tr') {
      const o: Doan[][] = [];
      for (const c of r.c) if (c.n === 'w:tc') { const ds: Doan[] = []; khoi(c, (y) => { if ('p' in y) ds.push(y.p); else ds.push(...y.bang.map((h) => ({ t: h.join(' | '), m: [], tieuDe: false }))); }); o.push(ds.filter((d) => d.t.trim())); }
      hang.push(o);
    }
    // Bảng dữ liệu (mỗi ô một dòng) giữ thành bảng; bảng dùng để trình bày thì đọc lần lượt từng ô
    if (hang.every((h) => h.every((o) => o.length <= 1)) && hang.some((h) => h.length > 1) && !hang.some((h) => h.some((o) => /^\*?\s*[A-E]\s*[.)]/.test(o[0]?.t.trim() || ''))))
      them({ bang: hang.map((h) => h.map((o) => o[0]?.t.trim() || '')) });
    else for (const h of hang) for (const o of h) o.forEach((p) => them({ p }));
  }
  const body = con(con(docXml(xml), 'w:document'), 'w:body');
  if (!body) throw new Error('Không đọc được nội dung tệp Word.');
  khoi(body, (x) => muc.push(x));
  return { muc, soAnh };
}
