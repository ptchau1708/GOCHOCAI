// Tạo tệp .docx tối giản (dùng cho tệp mẫu và kiểm thử). Không thư viện ngoài.
import { deflateRawSync } from 'node:zlib';

export interface Chu { t: string; b?: boolean; u?: boolean; mau?: string; nen?: string; xml?: string }
export type DoanVao = string | { r: (string | Chu)[]; kieu?: string; num?: [number, number]; giua?: boolean } | { bang: string[][] } | { xml: string };

const x = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (c: string | Chu): string => {
  if (typeof c === 'string') c = { t: c };
  if (c.xml) return c.xml;
  const pr = (c.b ? '<w:b/>' : '') + (c.mau ? `<w:color w:val="${c.mau}"/>` : '') + (c.nen ? `<w:highlight w:val="${c.nen}"/>` : '') + (c.u ? '<w:u w:val="single"/>' : '');
  return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}${c.t.split('\n').map((s) => s.split('\t').map((y) => `<w:t xml:space="preserve">${x(y)}</w:t>`).join('<w:tab/>')).join('<w:br/>')}</w:r>`;
};
const doan = (d: DoanVao): string => {
  if (typeof d === 'string') d = { r: [d] };
  if ('xml' in d) return d.xml;
  if ('bang' in d) return `<w:tbl><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((k) => `<w:${k} w:val="single" w:sz="4" w:color="999999"/>`).join('')}</w:tblBorders></w:tblPr><w:tblGrid>${d.bang[0].map(() => '<w:gridCol w:w="1200"/>').join('')}</w:tblGrid>${d.bang.map((h) => `<w:tr>${h.map((o) => `<w:tc><w:tcPr><w:tcW w:w="1200" w:type="dxa"/></w:tcPr>${doan(o)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
  const pr = (d.kieu ? `<w:pStyle w:val="${d.kieu}"/>` : '') + (d.num ? `<w:numPr><w:ilvl w:val="${d.num[1]}"/><w:numId w:val="${d.num[0]}"/></w:numPr>` : '') + (d.giua ? '<w:jc w:val="center"/>' : '');
  return `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ''}${d.r.map(run).join('')}</w:p>`;
};

const crcBang = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b: Buffer) => { let c = 0xffffffff; for (const k of b) c = crcBang[(c ^ k) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(tep: Record<string, string>): Buffer {
  const than: Buffer[] = [], muc: Buffer[] = []; let at = 0;
  for (const [ten, nd] of Object.entries(tep)) {
    const n = Buffer.from(ten), d = Buffer.from(nd), z = deflateRawSync(d);
    const h = Buffer.alloc(26); h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0x5821, 8);
    h.writeUInt32LE(crc(d), 10); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(d.length, 18); h.writeUInt16LE(n.length, 22);
    than.push(Buffer.from('PK\x03\x04', 'latin1'), h, n, z);
    const duoi = Buffer.alloc(14); duoi.writeUInt32LE(at, 10);
    muc.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), h, duoi, n);
    at += 30 + n.length + z.length;
  }
  const m = Buffer.concat(muc), k = Object.keys(tep).length, e = Buffer.alloc(22);
  e.write('PK\x05\x06', 'latin1'); e.writeUInt16LE(k, 8); e.writeUInt16LE(k, 10); e.writeUInt32LE(m.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...than, m, e]);
}

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const DAU = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const cap = (i: number, f: string, t: string) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${f}"/><w:lvlText w:val="${t}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${360 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
/** Danh sách tự đánh số có sẵn: 1 = "Câu 1." rồi "A."; 2 = "1." rồi "a)"; 3 = gạch đầu dòng; 4,5,6 = "A." đếm lại từ đầu */
export function taoDocx(ds: DoanVao[]): Buffer {
  const lai = (id: number) => `<w:num w:numId="${id}"><w:abstractNumId w:val="4"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`;
  return zip({
    '[Content_Types].xml': `${DAU}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`,
    '_rels/.rels': `${DAU}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${DAU}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>`,
    'word/styles.xml': `${DAU}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="26"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${[['Title', 'Title', 36, 'C55A11'], ['H1', 'heading 1', 32, '2A7F73'], ['H2', 'heading 2', 28, '1F3864']].map(([i, n, s, c]) => `<w:style w:type="paragraph" w:styleId="${i}"><w:name w:val="${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/></w:pPr><w:rPr><w:b/><w:color w:val="${c}"/><w:sz w:val="${s}"/></w:rPr></w:style>`).join('')}</w:styles>`,
    'word/numbering.xml': `${DAU}<w:numbering ${NS}><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="multilevel"/>${cap(0, 'decimal', 'Câu %1.')}${cap(1, 'upperLetter', '%2.')}</w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="multilevel"/>${cap(0, 'decimal', '%1.')}${cap(1, 'lowerLetter', '%2)')}</w:abstractNum><w:abstractNum w:abstractNumId="3"><w:multiLevelType w:val="hybridMultilevel"/>${cap(0, 'bullet', '•')}</w:abstractNum><w:abstractNum w:abstractNumId="4"><w:multiLevelType w:val="hybridMultilevel"/>${cap(0, 'upperLetter', '%1.')}</w:abstractNum>${[1, 2, 3].map((i) => `<w:num w:numId="${i}"><w:abstractNumId w:val="${i}"/></w:num>`).join('')}${[4, 5, 6].map(lai).join('')}</w:numbering>`,
    'word/document.xml': `${DAU}<w:document ${NS}><w:body>${ds.map(doan).join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  });
}
