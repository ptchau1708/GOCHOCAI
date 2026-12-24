// Tạo tệp Excel (.xlsx) ngay trên trình duyệt, không thư viện ngoài. Điểm là số thật, chữ là chữ (không bao giờ thành công thức).
export type Kieu = 'chu' | 'so' | 'phanTram' | 'ngay' | 'tieuDe' | 'dam' | 'mo' | 'dung' | 'sai' | 'cho' | 'giua';
/** v: chữ, số hoặc trống. f: công thức (không có dấu =), v là kết quả tính sẵn. */
export interface O { v: string | number | null; k?: Kieu; f?: string }
export type OVao = O | string | number | null;
export interface Trang { ten: string; dong: OVao[][]; rong: number[]; dongTieuDe: number; cotCoDinh?: number }   // dongTieuDe: dòng tiêu đề (từ 1), giữ yên khi cuộn, có nút lọc

const KIEU: Kieu[] = ['chu', 'so', 'phanTram', 'ngay', 'tieuDe', 'dam', 'mo', 'dung', 'sai', 'cho', 'giua'];
// XML 1.0 cấm các kí tự điều khiển và nửa cặp thay thế: có một kí tự là Excel báo tệp hỏng
// Duyệt theo cặp thay vì dùng (?<!…): Safari trước 16.4 không hiểu kiểu viết đó và báo lỗi khi tải tệp
const x = (s: string) => s.replace(/[\ud800-\udbff][\udc00-\udfff]|[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\ud800-\udfff]/g, (m) => (m.length === 2 ? m : '')).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const cot = (i: number): string => (i >= 26 ? cot(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
/** Ngày giờ theo đồng hồ của máy → số ngày của Excel */
export const ngayExcel = (d: Date) => (d.getTime() - d.getTimezoneOffset() * 60000) / 86400000 + 25569;

const crcBang = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const k of b) c = crcBang[(c ^ k) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
async function nen(d: Uint8Array): Promise<Uint8Array | null> {
  try { return new Uint8Array(await new Response(new Blob([d as BlobPart]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); }
  catch { return null; }      // máy cũ không nén được: để nguyên, tệp chỉ to hơn
}
async function zip(tep: Record<string, string>): Promise<Uint8Array> {
  const than: Uint8Array[] = [], muc: Uint8Array[] = []; let at = 0, dai = 0; const e = new TextEncoder();
  for (const [ten, nd] of Object.entries(tep)) {
    const n = e.encode(ten), d = e.encode(nd), z = await nen(d);
    const dau = (m: number, sig: number, off: number) => {
      const b = new Uint8Array(m + n.length), v = new DataView(b.buffer), o = off;
      v.setUint32(0, sig, true);
      v.setUint16(o - 2, 20, true); v.setUint16(o, 0x800, true); v.setUint16(o + 2, z ? 8 : 0, true); v.setUint16(o + 6, 0x5821, true);
      v.setUint32(o + 8, crc(d), true); v.setUint32(o + 12, (z || d).length, true); v.setUint32(o + 16, d.length, true); v.setUint16(o + 20, n.length, true);
      b.set(n, m); return { b, v };
    };
    const c = dau(46, 0x02014b50, 8); c.v.setUint16(4, 20, true); c.v.setUint32(42, at, true);
    than.push(dau(30, 0x04034b50, 6).b, z || d); muc.push(c.b);
    at += 30 + n.length + (z || d).length; dai += c.b.length;
  }
  const k = Object.keys(tep).length, cuoi = new Uint8Array(22), v = new DataView(cuoi.buffer);
  v.setUint32(0, 0x06054b50, true); v.setUint16(8, k, true); v.setUint16(10, k, true); v.setUint32(12, dai, true); v.setUint32(16, at, true);
  const out = new Uint8Array(at + dai + 22); let p = 0;
  for (const b of [...than, ...muc, cuoi]) { out.set(b, p); p += b.length; }
  return out;
}

const DAU = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/relationships', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const phong = (o = '') => `<font>${o}<sz val="11"/><name val="Calibri"/><family val="2"/></font>`;
const nenMau = (c: string) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/></patternFill></fill>`;
const xf = (o: { so?: number; f?: number; n?: number; v?: number; ngang?: string; xuong?: boolean }) => `<xf numFmtId="${o.so || 0}" fontId="${o.f || 0}" fillId="${o.n || 0}" borderId="${o.v ?? 1}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"${o.ngang ? ` horizontal="${o.ngang}"` : ''}${o.xuong ? ' wrapText="1"' : ''}/></xf>`;
const STYLES = `${DAU}<styleSheet xmlns="${M}"><numFmts count="1"><numFmt numFmtId="165" formatCode="dd/mm/yyyy hh:mm"/></numFmts>`
  + `<fonts count="6">${phong()}${phong('<b/>')}${phong('<b/><color rgb="FFFFFFFF"/>').replace('<b/><color rgb="FFFFFFFF"/><sz val="11"/>', '<b/><sz val="11"/><color rgb="FFFFFFFF"/>')}<font><i/><sz val="10"/><color rgb="FF6B7083"/><name val="Calibri"/><family val="2"/></font><font><sz val="11"/><color rgb="FF1E7B4B"/><name val="Calibri"/><family val="2"/></font><font><sz val="11"/><color rgb="FFB3261E"/><name val="Calibri"/><family val="2"/></font></fonts>`
  + `<fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${nenMau('2A9D8F')}${nenMau('E3F5E9')}${nenMau('FDE8EA')}${nenMau('FFF1D6')}</fills>`
  + `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map((s) => `<${s} style="thin"><color rgb="FFD9D9D9"/></${s}>`).join('')}<diagonal/></border></borders>`
  + `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${KIEU.length + 1}">${[
    xf({ v: 0 }), xf({ xuong: true }), xf({ ngang: 'center' }), xf({ so: 9, ngang: 'center' }), xf({ so: 165 }), xf({ f: 2, n: 2, ngang: 'center', xuong: true }), xf({ f: 1, v: 0 }), xf({ f: 3, v: 0 }),
    xf({ f: 4, n: 3, ngang: 'center' }), xf({ f: 5, n: 4, ngang: 'center' }), xf({ n: 5, ngang: 'center' }), xf({ ngang: 'center' })].join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export async function taoXlsx(trang: Trang[]): Promise<Uint8Array> {
  const chuoi = new Map<string, number>(); let dem = 0;
  const chi = (s: string) => { dem++; let i = chuoi.get(s); if (i === undefined) chuoi.set(s, i = chuoi.size); return i; };
  const to = trang.map((t, ti) => {
    const rong = Math.max(1, ...t.dong.slice(t.dongTieuDe - 1).map((d) => d.length));
    const dong = t.dong.map((d, r) => `<row r="${r + 1}">${d.map((c, i) => {
      const o: O = c !== null && typeof c === 'object' ? c : { v: c };
      const s = KIEU.indexOf(o.k || (typeof o.v === 'number' ? 'so' : 'chu')) + 1, a = `r="${cot(i)}${r + 1}" s="${s}"`;
      if (o.f) return typeof o.v === 'number' ? `<c ${a}><f>${x(o.f)}</f><v>${o.v}</v></c>` : `<c ${a} t="str"><f>${x(o.f)}</f><v>${x(o.v || '')}</v></c>`;
      if (typeof o.v === 'number') return Number.isFinite(o.v) ? `<c ${a}><v>${o.v}</v></c>` : `<c ${a}/>`;
      return o.v ? `<c ${a} t="s"><v>${chi(o.v.length > 32000 ? o.v.slice(0, 32000) + '…' : o.v)}</v></c>` : `<c ${a}/>`;
    }).join('')}</row>`).join('');
    const h = t.dongTieuDe, cc = t.cotCoDinh || 0;
    return `${DAU}<worksheet xmlns="${M}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView${ti === 0 ? ' tabSelected="1"' : ''} workbookViewId="0"><pane${cc ? ` xSplit="${cc}"` : ''} ySplit="${h}" topLeftCell="${cot(cc)}${h + 1}" activePane="${cc ? 'bottomRight' : 'bottomLeft'}" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${t.rong.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${dong}</sheetData>${t.dong.length > h ? `<autoFilter ref="A${h}:${cot(rong - 1)}${t.dong.length}"/>` : ''}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;
  });
  return zip({
    '[Content_Types].xml': `${DAU}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/>${to.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${T}sharedStrings+xml"/></Types>`,
    '_rels/.rels': `${DAU}<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${DAU}<workbook xmlns="${M}" xmlns:r="${R}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${trang.map((t, i) => `<sheet name="${x(t.ten.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${DAU}<Relationships xmlns="${P}">${to.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${to.length + 1}" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rId${to.length + 2}" Type="${R}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/styles.xml': STYLES,
    ...Object.fromEntries(to.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, s])),
    'xl/sharedStrings.xml': `${DAU}<sst xmlns="${M}" count="${dem}" uniqueCount="${chuoi.size}">${[...chuoi.keys()].map((s) => `<si><t xml:space="preserve">${x(s)}</t></si>`).join('')}</sst>`,
  });
}
