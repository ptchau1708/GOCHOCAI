// Từ nội dung tệp Word → góc, nhiệm vụ, câu hỏi. Không dùng AI: nhận theo chữ đầu dòng và định dạng.
// Không chắc thì báo thầy/cô (chưa có đáp án, dòng chưa dùng), không tự đoán.
import { DAM, GACH, MAU, NEN, type Doan, type Muc, type TepWord } from './docx';

export interface CauHoi { q: string; options: string[]; answer: number; hint: string; skills: string[] }   // answer = -1: chưa biết đáp án
export interface NhiemVu { title: string; type: 'quiz' | 'short_answer' | 'practice' | 'photo'; points: number; scoring_mode: string; skills: string[]; content: any }
export interface Goc { name: string; emoji: string; description: string; knowledge_text: string; tasks: NhiemVu[] }
export interface KetQua { title: string; subject: string; grade: number | null; minutes: number | null; coGoc: boolean; stations: Goc[]; canhBao: string[]; chuaDung: string[] }

const CACH_CHAM: Record<string, string> = { quiz: 'individual', short_answer: 'individual', practice: 'group_equal', photo: 'group_equal' };
const TEN_LOAI: Record<string, string> = { quiz: 'Trắc nghiệm', short_answer: 'Tự luận', practice: 'Thực hành', photo: 'Sản phẩm của em' };
const MON = ['Tiếng Việt', 'Toán', 'Khoa học', 'Lịch sử và Địa lí', 'Đạo đức', 'Tin học', 'Công nghệ', 'Tiếng Anh', 'Âm nhạc', 'Mĩ thuật', 'Hoạt động trải nghiệm', 'Tự nhiên và Xã hội'];

interface Dong { t: string; m: number[]; dam: boolean; khoa?: Map<number, string> }
interface PhuongAn { t: string; m: number[]; nhan: number; sao: boolean }
interface Cau { so: number | null; q: string; opts: PhuongAn[]; thuong: boolean; da: string; hint: string; diem: number | null; mota: string }
interface NV { ten: string; loai: NhiemVu['type'] | null; diem: number | null; cham: string | null; skills: string[]; prompt: string[]; steps: string[]; tieuChi: string[]; mau: string[]; cau: Cau[]; ro: boolean }
interface G { ten: string; mota: string[]; kt: string[]; nv: NV[] }

const gon = (s: string) => s.replace(/[ \t\u00a0]+/g, ' ').trim();
const hoaDau = (s: string) => { s = gon(s); if (s.length > 3 && s === s.toUpperCase() && s !== s.toLowerCase()) s = s.toLowerCase(); return s ? s[0].toUpperCase() + s.slice(1) : s; };
const cat = (d: { t: string; m: number[] }, a: number, b = d.t.length) => {
  while (a < b && /\s/.test(d.t[a])) a++; while (b > a && /\s/.test(d.t[b - 1])) b--;
  return { t: d.t.slice(a, b), m: d.m.slice(a, b) };
};

// ── Nhận dạng dòng ────────────────────────────────────────────
const TEN_GOC = 'khám phá|thực hành|sáng tạo|trải nghiệm|phân tích|quan sát|áp dụng|vận dụng|luyện tập|ôn tập|đọc|viết|nghệ thuật|học tập|thư giãn|trò chơi|củng cố|mở rộng|tìm hiểu|kiến thức|thí nghiệm|nghe|nói|vẽ|tính toán';
function laGoc(d: Dong): string | null {
  let m = /^(?:góc|trạm)\s*(?:số\s*)?(\d{1,2})\s*(?:$|[:.–—-]\s*(.*)$|(\(.*)$)/i.exec(d.t);
  if (m) return gon(m[2] ?? m[3] ?? '') || `Góc ${m[1]}`;
  m = new RegExp(`^(?:góc|trạm)\\s+((?:học\\s+)?(?:${TEN_GOC}))\\s*(\\([^)]*\\))?\\s*[:.]?$`, 'i').exec(d.t);
  if (m) return gon(m[1] + ' ' + (m[2] || ''));
  m = /^(?:góc|trạm)\s+(.{2,40}?)\s*:?$/i.exec(d.t);
  return m && d.dam && !/[.?!,]$/.test(d.t) && !/^(vuông|nhọn|tù|bẹt|đỉnh|\d)/i.test(m[1]) ? m[1] : null;
}
const loaiTu = (s: string): NhiemVu['type'] | null => /trắc nghiệm/i.test(s) ? 'quiz' : /tự luận|trả lời ngắn/i.test(s) ? 'short_answer' : /thực hành|các bước/i.test(s) ? 'practice' : /chụp ảnh|nộp ảnh|hình ảnh|^ảnh$/i.test(s) ? 'photo' : null;
const chamTu = (s: string) => /nhóm trưởng/i.test(s) ? 'group_leader_tag' : /(cả|theo|điểm)\s+nhóm|^\s*nhóm\s*$/i.test(s) ? 'group_equal' : /cá nhân/i.test(s) ? 'individual' : null;
const diemTu = (s: string) => { const m = /(\d+(?:[.,]\d+)?)\s*(?:điểm|đ)(?![\p{L}\d])/iu.exec(s); return m ? +m[1].replace(',', '.') : null; };
const phutTu = (s: string) => { const m = /(\d{1,2})\s*(?:phút|['’])/i.exec(s); return m ? +m[1] : null; };
// Bỏ "(10 điểm)", "(Trắc nghiệm, 10 điểm)", "(8 phút)" khỏi tên; ngoặc có nội dung khác thì giữ
const boNgoac = (s: string) => gon(s.replace(/[([]([^()[\]]*)[)\]]/g, (m, x: string) => (diemTu(x) !== null || phutTu(x) !== null || loaiTu(x) || chamTu(x) ? ' ' : m))).replace(/^[:.\-–—\s]+/, '').replace(/\s*[:\-–—]\s*$/, '');

const TRUONG: [RegExp, string][] = [
  [/^(?:hướng dẫn(?: học sinh| hs)?|mô tả|mục tiêu)\s*:\s*/i, 'mota'],
  [/^(?:kiến thức(?: bài học| cần nhớ| trọng tâm)?|nội dung(?: bài học| kiến thức)?|ghi nhớ|bài đọc|ngữ liệu|đoạn văn)\s*:\s*/i, 'kt'],
  [/^(?:tiêu chí(?: chấm(?: điểm)?| đánh giá)?|hướng dẫn chấm|biểu điểm)\s*:\s*/i, 'tieuchi'],
  [/^(?:bài mẫu|đáp án mẫu|đáp án gợi ý|gợi ý đáp án|gợi ý trả lời|bài làm mẫu)\s*:\s*/i, 'mau'],
  [/^(?:đề bài|đề|yêu cầu|câu hỏi|nhiệm vụ của em)\s*:\s*/i, 'prompt'],
  [/^(?:các bước(?: thực hiện| làm)?|cách làm|tiến hành)\s*:\s*/i, 'steps'],
  [/^(?:💡\s*)?(?:gợi ý|hint)\s*:\s*/i, 'hint'],
  [/^(?:mã )?(?:kĩ|kỹ) năng\s*:\s*/i, 'skills'],
  [/^(?:cách chấm|tính điểm|chấm)\s*:\s*/i, 'cham'],
  [/^(?:số )?điểm\s*:\s*/i, 'diem'],
];
const DAP_AN = /^(?:=>|→|⇒|[-–])?\s*(?:đáp án(?: đúng)?|đ\/a|đáp số|chọn(?=\s*(?:đáp án\s*)?:?\s*[A-E]\s*\.?$)|trả lời)\s*(?:đúng\s*)?(?:là\s*)?(?:đáp án\s*)?[:.]?\s*/i;

function khoaTuChu(t: string, trongKhoa: boolean): Map<number, string> | null {
  const than = t.replace(/^(?:bảng\s+)?đáp án(?:\s+trắc nghiệm)?\s*:?\s*/i, '');
  const re = /(?:câu\s*)?(\d{1,3})\s*[.\-–:)]?\s*([A-E])(?![\p{L}\d])/giu;
  const cap = [...than.matchAll(re)].filter((x) => x[2] === x[2].toUpperCase());
  if (!cap.length || than.replace(re, '').replace(/[\s,;|.\-–()]/g, '')) return null;
  return cap.length >= 2 || trongKhoa || than !== t ? new Map(cap.map((x) => [+x[1], x[2]])) : null;
}
function khoaTuBang(h: string[][]): Map<number, string> | null {
  const so = (s: string) => { const m = /^(?:câu\s*)?(\d{1,3})\.?$/i.exec(s.trim()); return m ? +m[1] : null; };
  const ch = (s: string) => { const m = /^([A-E])\.?$/.exec(s.trim()); return m ? m[1] : null; };
  const k = new Map<number, string>();
  const doi = (a: string[], b: string[]) => a.forEach((x, i) => { const n = so(x), c = ch(b[i] || ''); if (n !== null && c) k.set(n, c); });
  for (let i = 0; i + 1 < h.length; i++) doi(h[i], h[i + 1]);
  if (!k.size) for (const r of h) for (let i = 0; i + 1 < r.length; i++) doi([r[i]], [r[i + 1]]);
  return k.size && k.size >= (h.flat().filter((x) => so(x) !== null).length) / 2 ? k : null;
}

// Tách "A. … B. … C. …" trên một dòng. tiep = chữ cái đang chờ (0 = A)
const NHAN = /(^|[\s|])(\*?)\s*(\(?)([A-Ea-e])\s*([.)/])(?=\s|\p{L}|\d|[-+(√$"“'‘…._])/gu;
function tachPA(d: { t: string; m: number[] }, tiep: number, dauDong: boolean): { truoc: { t: string; m: number[] }; opts: PhuongAn[]; thuong: boolean } | null {
  let cho = tiep, kieu: boolean | null = null; const cho_: { i: number; s: number; e: number; sao: boolean }[] = [];
  for (const x of d.t.matchAll(NHAN)) {
    const thuong = x[4] === x[4].toLowerCase(), i = x[4].toUpperCase().charCodeAt(0) - 65;
    if (thuong && x[5] !== ')' && x[5] !== '.') continue;
    if (i !== cho || (kieu !== null && kieu !== thuong)) continue;
    kieu = thuong; const at = x.index! + x[1].length;
    cho_.push({ i: at + x[0].slice(x[1].length).indexOf(x[4]), s: at, e: x.index! + x[0].length, sao: !!x[2] }); cho++;
  }
  if (!cho_.length || (dauDong ? cho_[0].s !== 0 && d.t.slice(0, cho_[0].s).trim() !== '' : cho_.length < 2)) return null;
  const opts = cho_.map((c, k) => {
    const y = cat(d, c.e, cho_[k + 1]?.s); let sao = c.sao;
    const dung = /^\*\s*|\s*\*$|\s*[([]\s*(?:đúng|đ|đáp án đúng|✓|✔|x)\s*[)\]]$|\s*[✓✔✅]$/i;
    if (dung.test(y.t)) { sao = true; const m = dung.exec(y.t)!; return { ...(m.index === 0 && y.t[0] === '*' ? cat(y, m[0].length) : cat(y, 0, m.index)), nhan: d.m[c.i] || 0, sao }; }
    return { ...cat({ t: y.t.replace(/[|;]\s*$/, ''), m: y.m }, 0), nhan: d.m[c.i] || 0, sao };
  });
  return { truoc: cat(d, 0, cho_[0].s), opts, thuong: !!kieu };
}

// Đáp án theo định dạng: đúng MỘT phương án khác hẳn các phương án còn lại
function dapAnTheoDang(o: PhuongAn[]): number {
  const mot = (f: (x: PhuongAn) => boolean) => { const k = o.map(f); return k.filter(Boolean).length === 1 ? k.indexOf(true) : -1; };
  const than = (x: PhuongAn, b: number) => { const n = [...x.m.keys()].filter((i) => /\S/.test(x.t[i])); return n.length > 0 && n.filter((i) => x.m[i] & b).length >= n.length * 0.6; };
  let r = mot((x) => x.sao);
  for (const b of [GACH, NEN, MAU, DAM]) { if (r < 0) r = mot((x) => than(x, b)); if (r < 0) r = mot((x) => !!(x.nhan & b)); }
  return r;
}

// ── Bóc tách ──────────────────────────────────────────────────
export function bocTach(tep: TepWord, tenTep = ''): KetQua {
  const canhBao: string[] = [], chuaDung: string[] = [];
  const dong: Dong[] = tep.muc.flatMap((x: Muc): Dong[] => {
    if ('bang' in x) {
      const khoa = khoaTuBang(x.bang); if (khoa) return [{ t: '', m: [], dam: false, khoa }];
      return x.bang.map((h) => gon(h.join(' | '))).filter((t) => t.replace(/[|\s]/g, '')).map((t) => ({ t, m: [], dam: false }));
    }
    const p: Doan = x.p; const y = cat({ t: p.t.replace(/[\u00a0\u2002-\u200a\t]/g, ' ').replace(/[\u200b\ufeff]/g, ' '), m: p.m }, 0);
    if (!/[\p{L}\d]/u.test(y.t)) return [];           // dòng trống, dòng chấm …… để viết, đường kẻ
    const chuCo = [...y.t].length ? y.m.filter((f, i) => /\S/.test(y.t[i]) && f & DAM).length : 0;
    return [{ ...y, dam: p.tieuDe || chuCo >= y.t.replace(/\s/g, '').length * 0.7 }];
  });

  const coGoc = dong.some((d) => laGoc(d) !== null);
  const kq: KetQua = { title: '', subject: '', grade: null, minutes: null, coGoc, stations: [], canhBao, chuaDung };
  const goc: G[] = []; let g = null as G | null, nv = null as NV | null, c = null as Cau | null;
  let o: string = 'dau', trongKhoa = false, phan: { loai: NhiemVu['type']; diem: number | null } | null = null;
  const canG = () => (g ??= (goc.push({ ten: '', mota: [], kt: [], nv: [] }), goc[goc.length - 1]));
  const moNV = (p: Partial<NV>): NV => { const n: NV = { ten: '', loai: null, diem: null, cham: null, skills: [], prompt: [], steps: [], tieuChi: [], mau: [], cau: [], ro: false, ...p }; canG().nv.push(n); nv = n; c = null; return n; };

  const cauDau = (t: string): { so: number | null; con: number; ro: boolean } | null => {
    let m = /^(?:câu(?:\s+hỏi)?|question)\s*(\d{1,3})\s*(?=[.:)(/–-]|\s|$)[.:)/–-]?\s*/i.exec(t); if (m) return { so: +m[1], con: m[0].length, ro: true };
    m = /^bài(?:\s+tập)?\s*(\d{1,3})\s*(?=[.:)(]|$)[.:)]?\s*/i.exec(t); if (m) return { so: +m[1], con: m[0].length, ro: true };
    m = /^(\d{1,3})\s*[.)]\s*(?=\D)/.exec(t); return m ? { so: +m[1], con: m[0].length, ro: false } : null;
  };
  // Câu hỏi này có phương án A. phía dưới không?
  const coPA = (i: number) => {
    const s = cauDau(dong[i].t); if (tachPA(cat(dong[i], s?.con || 0), 0, false)) return true;
    for (let j = i + 1; j < Math.min(dong.length, i + 9); j++) {
      if (dong[j].khoa || laGoc(dong[j]) !== null || cauDau(dong[j].t)) return false;
      const p = tachPA(dong[j], 0, true); if (p && p.opts.length) return true;
    }
    return false;
  };
  // Bảng đáp án cuối bài: "1.A 2.C…" → điền cho câu cùng số thứ tự còn thiếu đáp án
  const apKhoa = (k: Map<number, string>) => {
    const cau = goc.flatMap((x) => x.nv).flatMap((x) => x.cau).filter((x) => x.opts.length && !x.da);
    for (const [n, ch] of k) {
      const cung = cau.filter((x) => x.so === n), f = cung.length > 1 ? cung.filter((x) => dapAnTheoDang(x.opts) < 0) : cung;
      if (f.length === 1) {
        const dg = dapAnTheoDang(f[0].opts), kh = ch.charCodeAt(0) - 65;
        if (dg >= 0 && dg !== kh) canhBao.push(`Câu ${n}: trong đề đánh dấu ${'ABCDE'[dg]} nhưng bảng đáp án ghi ${ch}. App lấy theo bảng đáp án, thầy/cô kiểm lại giúp.`);
        f[0].da = ch;
      }
      else if (f.length > 1) canhBao.push(`Bảng đáp án có câu ${n} nhưng trong tệp có ${f.length} câu số ${n}: thầy/cô chọn đáp án giúp.`);
    }
  };
  const datDa = (x: Cau, t: string) => { const m = /^([A-Ea-e])(?=$|[\s.,):;])/.exec(t); x.da = m ? m[1].toUpperCase() : t; };

  for (let i = 0; i < dong.length; i++) {
    const d = dong[i], t = d.t;
    if (d.khoa) { apKhoa(d.khoa); trongKhoa = false; continue; }
    if (/^(?:bảng\s+|phần\s+)?(?:đáp án|hướng dẫn chấm)(?:\s+(?:và|trắc nghiệm|tham khảo|phần).*)?\s*:?$/i.test(t)) { trongKhoa = true; c = null; o = 'khoa'; continue; }
    const khoa = khoaTuChu(t, trongKhoa); if (khoa) { apKhoa(khoa); continue; }

    const tg = laGoc(d);
    if (tg !== null) {
      kq.minutes = Math.max(kq.minutes || 0, phutTu(tg) || 0) || null;
      const ten = hoaDau(boNgoac(tg)) || `Góc ${goc.length + 1}`;
      g = { ten: /^(góc|trạm)\b/i.test(ten) || ten.length > 40 ? ten : 'Góc ' + ten[0].toLowerCase() + ten.slice(1), mota: [], kt: [], nv: [] };
      if (g.ten.startsWith('Góc ') && ten.length <= 40 && !/^góc/i.test(ten)) g.ten = `Góc ${ten}`;
      goc.push(g); nv = null; c = null; o = 'mota'; trongKhoa = false; phan = null; continue;
    }

    // Đầu bài: tên bài, môn, khối
    if (!g && !nv) {
      if (/^(?:trường|phòng (?:gd|giáo dục)|sở (?:gd|giáo dục)|ubnd|uỷ ban|ủy ban|họ (?:và |, ?)?tên|họ tên|năm học|số báo danh|giáo viên|người soạn|gv|ngày (?:soạn|dạy)|thứ |tổ |tuần |tiết |cộng hòa|cộng hoà|độc lập)/i.test(t) && t.length < 120) {
        const kh = /lớp\s*:?\s*(\d{1,2})/i.exec(t); if (kh) kq.grade ??= Math.min(12, Math.max(1, +kh[1]));
        continue;
      }
      let m = /^(?:tên phiên|phiên(?: học)?|tên bài(?: học)?|bài học|bài dạy|bài|chủ đề|tiêu đề)(?:\s*\d{1,3})?\s*:\s*(.+)$/i.exec(t); if (m && (coGoc || !coPA(i))) { kq.title = m[1]; continue; }
      m = /^môn(?: học)?\s*:?\s+(.+)$/i.exec(t) || /^môn(?: học)?\s*:\s*(.+)$/i.exec(t);
      const kh = /(?:khối|lớp)\s*:?\s*(\d{1,2})/i.exec(t); if (kh && t.length < 90) kq.grade ??= Math.min(12, Math.max(1, +kh[1]));
      if (m && t.length < 90) { const s = m[1].split(/\s*[-–|,;]\s*|\s+(?=khối|lớp)/i)[0]; kq.subject = MON.find((x) => x.toLowerCase().replace(/ỹ/g, 'ĩ') === s.toLowerCase().replace(/ỹ/g, 'ĩ').replace('lý', 'lí')) || hoaDau(s); continue; }
      if (/^(?:khối|lớp)\s*:?\s*\d{1,2}\w*\s*$/i.test(t)) continue;
      m = /^thời gian(?: mỗi góc)?\s*:\s*(.+)$/i.exec(t); if (m) { kq.minutes = phutTu(m[1]); continue; }
    }

    // "I. TRẮC NGHIỆM (7 điểm)", "Phần 2: Tự luận"
    const ph = /^(?:phần\s*)?(?:(?:[IVX]{1,4}|\d|[A-D])\s*[.:)–-]?\s*)?(?:phần\s*)?(?:câu hỏi\s+|bài tập\s+)?(trắc nghiệm|tự luận)(?=$|[\s:.(–-])(.*)$/i.exec(t);
    if (ph && t.length < 90 && !/[?]$/.test(t)) { phan = { loai: loaiTu(ph[1])!, diem: diemTu(ph[2]) }; nv = null; c = null; o = 'phan'; canG(); continue; }

    const n = /^(?:nhiệm vụ|nv)\s*(\d{1,2})?\s*(?=$|[:.(–\-[])(.*)$/i.exec(t) || /^hoạt động\s*(\d{1,2})\s*(?=$|[:.(–\-[])(.*)$/i.exec(t);
    if (n) {
      const s = n[2], ten = boNgoac(s), trongNgoac = (s.match(/[([][^()[\]]*[)\]]/g) || []).join(' ');
      moNV({ ro: true, ten: hoaDau(ten), loai: loaiTu(trongNgoac) || loaiTu(ten), diem: diemTu(trongNgoac), cham: chamTu(trongNgoac) });
      o = 'prompt'; phan = null; trongKhoa = false; continue;
    }

    const f = TRUONG.find(([re]) => re.test(t));
    if (f && !(f[1] === 'mota' && nv && c)) {
      const v = cat(d, f[0].exec(t)![0].length).t;
      if (f[1] === 'hint') { if (c) { c.hint = gon(c.hint + ' ' + v); o = 'hint'; } else if (nv) { nv.prompt.push(t); o = 'prompt'; } else chuaDung.push(t); continue; }
      if (f[1] === 'mota') { if (nv) { if (v) nv.prompt.push(v); o = 'prompt'; } else { if (v) canG().mota.push(v); o = 'mota'; } continue; }
      if (f[1] === 'kt') { if (v) canG().kt.push(v); canG(); c = null; o = 'kt'; continue; }
      const cauNay: Cau | null = c;
      if (!nv && (f[1] === 'prompt' || f[1] === 'steps')) moNV({});
      if (nv) {
        const x = nv as NV;
        if (f[1] === 'skills') x.skills.push(...v.split(/[,;\s]+/).filter(Boolean));
        else if (f[1] === 'cham') x.cham = chamTu(v) || x.cham;
        else if (f[1] === 'diem') x.diem = diemTu(v + ' điểm');
        else if (f[1] === 'mau' && cauNay && !(cauNay as Cau).opts.length) { (cauNay as Cau).da = v; o = 'mauCau'; }
        else { if (v) (f[1] === 'tieuchi' ? x.tieuChi : f[1] === 'mau' ? x.mau : f[1] === 'steps' ? x.steps : x.prompt).push(v); o = f[1]; }
        continue;
      }
      chuaDung.push(t); continue;
    }

    // Đáp án của câu đang xét
    const da = DAP_AN.exec(t);
    if (da && da[0].trim().length > 1 && (c || nv)) {
      const v = t.slice(da[0].length).trim();
      if (c) datDa(c, v); else (nv as unknown as NV).mau.push(v);
      o = c && !(c as Cau).opts.length ? 'mauCau' : c ? 'xongCau' : 'mau'; continue;
    }

    // Phương án A. B. C.
    if (c && o !== 'hint') {
      const p = tachPA(d, (c as Cau).opts.length, true);
      if (p && (!(c as Cau).opts.length || p.thuong === (c as Cau).thuong)) { (c as Cau).opts.push(...p.opts); (c as Cau).thuong = p.thuong; o = 'pa'; continue; }
    }

    // Câu hỏi mới
    const dauCau = cauDau(t), nvn = nv as NV | null;
    if (dauCau && nvn?.loai !== 'practice' && nvn?.loai !== 'photo') {
      const pa = coPA(i), kieuCau = dauCau.ro || pa || (nvn?.loai === 'quiz') || (!!nvn?.cau.length && !['kt', 'steps'].includes(o)) || (phan && o !== 'kt');
      const trongDe = nvn?.ro && nvn.loai === 'short_answer' && !pa;      // tự luận nhiều ý: giữ nguyên trong đề
      if (kieuCau && !trongDe && !(o === 'steps' && !dauCau.ro) && !(o === 'kt' && !dauCau.ro && !pa)) {
        if (!nvn) moNV({ loai: phan?.loai ?? null, diem: phan?.diem ?? null });
        const y = cat(d, dauCau.con), dm = /^\s*[([][^()[\]]*[)\]]\s*[.:]?\s*/.exec(y.t);
        const diem = dm ? diemTu(dm[0]) : null, z = dm && diem !== null ? cat(y, dm[0].length) : y;
        const p = tachPA(z, 0, false);
        c = { so: dauCau.so, q: p ? p.truoc.t : z.t, opts: p?.opts || [], thuong: p?.thuong || false, da: '', hint: '', diem, mota: '' };
        (nv as unknown as NV).cau.push(c); o = p ? 'pa' : 'cau'; continue;
      }
    }

    // Dòng nối tiếp
    if (c) {
      const x = c as Cau;
      if (o === 'cau') { const p = tachPA(d, 0, false); if (p) { x.q += (p.truoc.t ? '\n' + p.truoc.t : ''); x.opts = p.opts; x.thuong = p.thuong; o = 'pa'; } else x.q += (x.q ? '\n' : '') + t; continue; }
      if (o === 'mauCau') { x.da += '\n' + t; continue; }
      if (o === 'hint') { x.hint += ' ' + t; continue; }
      if (o === 'pa' && /^[\p{Ll}(]/u.test(t)) { const l = x.opts[x.opts.length - 1]; l.t += ' ' + t; l.m.push(0, ...d.m); continue; }
      chuaDung.push(t); continue;
    }
    if (nvn) {
      const buoc = /^(?:[-–•+*]|bước\s*\d+\s*[:.)]?|\d{1,2}\s*[.)])\s*(.+)$/i.exec(t);
      if ((o === 'steps' || (nvn.loai === 'practice') || (nvn.loai === null && (/^bước/i.test(t) || nvn.steps.length))) && o !== 'tieuchi' && o !== 'mau' && (buoc || o === 'steps')) { nvn.steps.push(gon(buoc ? buoc[1] : t)); continue; }
      (o === 'tieuchi' ? nvn.tieuChi : o === 'mau' ? nvn.mau : nvn.prompt).push(t); continue;
    }
    if (trongKhoa) { chuaDung.push(t); continue; }
    if (g) { ((o === 'kt' ? (g as G).kt : o === 'phan' ? chuaDung : (g as G).mota)).push(t); continue; }
    if (!kq.title && t.length <= 120) { kq.title = hoaDau(t); continue; }
    if (coGoc) chuaDung.push(t); else { canG().kt.push(t); o = 'kt'; }
  }

  // ── Đổi sang dạng của app ───────────────────────────────────
  if (kq.title.length > 3 && kq.title === kq.title.toUpperCase()) kq.title = hoaDau(kq.title);
  kq.title = kq.title.slice(0, 120) || gon(tenTep.replace(/\.docx$/i, '').replace(/[_]+/g, ' ')).slice(0, 120) || 'Phiên học từ tệp Word';
  let dai = 0; const gh = (s: string, n: number) => { s = s.trim(); if (s.length > n) dai++; return s.slice(0, n); };
  const lamCau = (x: Cau): CauHoi | null => {
    let opts = x.opts.filter((p) => p.t.trim()); let q = x.q.trim();
    const duoi = /\s*[([]?\s*(?:đáp án|đ\/a)\s*(?:đúng\s*)?(?:là\s*)?:?\s*([A-E])\s*[)\]]?\.?$/i;
    for (const p of [q, opts[opts.length - 1]?.t || '']) { const m = duoi.exec(p); if (m && opts.length && !x.da) { x.da = m[1]; if (p === q) q = q.replace(duoi, ''); else opts[opts.length - 1].t = p.replace(duoi, ''); } }
    const ds = /^\s*(đúng|sai|đ|s)\s*[.]?$/i.exec(x.da);
    if (!opts.length && ds) return { q: gh(q.replace(/\s*[([]\s*(?:đ(?:úng)?\s*[/,]\s*s(?:ai)?)\s*[)\]]\s*$/i, ''), 500), options: ['Đúng', 'Sai'], answer: /^đ/i.test(ds[1]) ? 0 : 1, hint: gh(x.hint, 300), skills: [] };
    if (opts.length < 2) return null;
    if (opts.length > 5) { opts = opts.slice(0, 5); canhBao.push(`Câu ${x.so ?? ''} có hơn 5 lựa chọn, chỉ lấy 5.`); }
    let a = /^[A-E]$/.test(x.da) ? x.da.charCodeAt(0) - 65 : x.da ? opts.findIndex((p) => gon(p.t).toLowerCase() === gon(x.da).toLowerCase()) : dapAnTheoDang(opts);
    if (a >= opts.length) a = -1;
    if (x.thuong && a < 0) return null;           // a) b) c) không có đáp án: là các ý của câu tự luận
    return { q: gh(q, 500), options: opts.map((p) => gh(p.t, 200)), answer: a, hint: gh(x.hint, 300), skills: [] };
  };
  const nguyen = (n: number | null, md: number) => (n === null ? md : Math.min(100, Math.max(1, Math.round(n))));
  kq.stations = goc.map((x, gi): Goc => {
    const tasks: NhiemVu[] = [];
    for (const n of x.nv) {
      const them = (type: NhiemVu['type'], title: string, content: any, diem = n.diem) => tasks.push({ title: gh(title, 150) || TEN_LOAI[type], type, points: nguyen(diem, 10), scoring_mode: n.cham || CACH_CHAM[type], skills: n.skills, content });
      const de = n.prompt.join('\n');
      if (!n.cau.length) {
        const loai: NhiemVu['type'] = n.loai && n.loai !== 'quiz' ? n.loai : n.steps.length ? 'practice' : /chụp (?:lại )?(?:ảnh|hình|sản phẩm|bài)/i.test(n.ten + ' ' + de) ? 'photo' : 'short_answer';
        if (n.loai === 'quiz') canhBao.push(`“${n.ten || 'Nhiệm vụ trắc nghiệm'}” không có câu hỏi A, B, C nào nên chuyển thành tự luận.`);
        if (!n.ten && !de && !n.steps.length) continue;
        if (n.steps.length > 12) canhBao.push(`“${n.ten}” có hơn 12 bước, chỉ lấy 12.`);
        them(loai, n.ten, loai === 'practice' ? { prompt: gh(de, 1000), steps: n.steps.slice(0, 12).map((s) => gh(s, 200)) }
          : loai === 'photo' ? { prompt: gh(de || n.ten, 1000) } : { prompt: gh(de || n.ten, 1000), rubric: gh(n.tieuChi.join('\n'), 1000), sample: gh(n.mau.join('\n'), 1500) });
        continue;
      }
      if (de) { const k = `${n.ten ? n.ten + ': ' : ''}${de}`; x.mota.push(k); }
      const qs: CauHoi[] = [], tl: Cau[] = [];
      for (const y of n.cau) { const k = lamCau(y); if (k) qs.push(k); else tl.push(y); }
      for (let k = 0; k < qs.length; k += 15) {
        const phanCau = qs.slice(k, k + 15), nhieu = qs.length > 15;
        them('quiz', (n.ten || TEN_LOAI.quiz) + (nhieu ? ` (phần ${k / 15 + 1})` : ''), { questions: phanCau }, n.diem !== null && nhieu ? (n.diem * phanCau.length) / qs.length : n.diem);
      }
      for (const y of tl) {
        const yCon = y.opts.map((p, k) => `${y.thuong ? 'abcde'[k] + ')' : 'ABCDE'[k] + '.'} ${p.t}`);
        them('short_answer', n.ten && n.cau.length === 1 ? n.ten : `Câu ${y.so ?? tasks.length + 1}`, { prompt: gh([y.q, ...yCon, y.hint && `Gợi ý: ${y.hint}`].filter(Boolean).join('\n'), 1000), rubric: gh(n.tieuChi.join('\n'), 1000), sample: gh(y.da || n.mau.join('\n'), 1500) },
          y.diem ?? (n.diem !== null && !qs.length ? n.diem / tl.length : null));
      }
    }
    if (tasks.length > 12) canhBao.push(`${x.ten || 'Tệp'} có ${tasks.length} nhiệm vụ, mỗi góc tối đa 12: ${tasks.length - 12} nhiệm vụ cuối bị bỏ.`);
    return { name: gh(x.ten, 80) || `Góc ${gi + 1}`, emoji: bieuTuong(x.ten, gi), description: gh(x.mota.join('\n'), 1000), knowledge_text: gh(x.kt.join('\n'), 20000), tasks: coGoc ? tasks.slice(0, 12) : tasks };
  });
  if (kq.stations.length > 10) { canhBao.push(`Tệp có ${kq.stations.length} góc, mỗi phiên tối đa 10: chỉ lấy 10 góc đầu.`); kq.stations = kq.stations.slice(0, 10); }
  if (dai) canhBao.push(`Có ${dai} đoạn quá dài đã bị cắt bớt.`);
  if (tep.soAnh) canhBao.push(`Tệp có ${tep.soAnh} hình ảnh. App chưa đưa ảnh vào câu hỏi được, thầy/cô xem lại những câu cần hình.`);
  return kq;
}

function bieuTuong(ten: string, i: number) {
  const b: [RegExp, string][] = [[/khám phá|quan sát|tìm hiểu/i, '🔍'], [/thực hành|luyện tập/i, '✋'], [/sáng tạo|nghệ thuật|vẽ/i, '🎨'], [/trải nghiệm/i, '🌱'], [/đọc/i, '📖'], [/viết/i, '✍️'], [/tính|toán/i, '🧮'], [/thí nghiệm|phân tích/i, '🔬'], [/nghe|hát|nhạc/i, '🎵'], [/bản đồ|địa/i, '🗺️'], [/vận dụng|áp dụng|mở rộng/i, '💡'], [/trò chơi|củng cố/i, '🧩']];
  return b.find(([re]) => re.test(ten))?.[1] || ['🔍', '✋', '🎨', '🌱', '📖', '✍️', '🧮', '🔬', '💡', '🧩'][i % 10];
}

/** Tệp không chia góc (đề, phiếu bài tập): chia đều câu hỏi vào n góc theo đúng thứ tự. */
export function chiaDeu(kq: KetQua, n: number): Goc[] {
  const TEN = ['Góc Khám phá', 'Góc Thực hành', 'Góc Sáng tạo', 'Góc Trải nghiệm', 'Góc Luyện tập', 'Góc Vận dụng', 'Góc Củng cố', 'Góc Mở rộng', 'Góc 9', 'Góc 10'];
  const nv = kq.stations.flatMap((s) => s.tasks);
  const cau: CauHoi[] = nv.filter((t) => t.type === 'quiz').flatMap((t) => t.content.questions.map((q: CauHoi) => ({ ...q, skills: q.skills.length ? q.skills : t.skills })));
  const khac = nv.filter((t) => t.type !== 'quiz');
  const tong = cau.length + khac.length, moc = (i: number) => Math.round((tong * i) / n);      // tính chung cả hai loại để không góc nào trống
  const kt = kq.stations.map((s) => s.knowledge_text).filter(Boolean).join('\n').slice(0, 20000), mt = kq.stations.map((s) => s.description).filter(Boolean).join('\n').slice(0, 1000);
  return Array.from({ length: n }, (_, i): Goc => {
    const q = cau.slice(moc(i), moc(i + 1)), tasks: NhiemVu[] = [];
    for (let k = 0; k < q.length; k += 15) tasks.push({ title: q.length > 15 ? `Trắc nghiệm (phần ${k / 15 + 1})` : 'Trắc nghiệm', type: 'quiz', points: 10, scoring_mode: 'individual', skills: [], content: { questions: q.slice(k, k + 15) } });
    return { name: TEN[i], emoji: bieuTuong(TEN[i], i), description: mt, knowledge_text: kt, tasks: [...tasks, ...khac.slice(Math.max(0, moc(i) - cau.length), Math.max(0, moc(i + 1) - cau.length))].slice(0, 12) };
  });
}
export const thieuDapAn = (st: Goc[]) => st.reduce((a, s) => a + s.tasks.reduce((b, t) => b + (t.type === 'quiz' ? t.content.questions.filter((q: CauHoi) => q.answer < 0).length : 0), 0), 0);
