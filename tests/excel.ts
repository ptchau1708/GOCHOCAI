// Kiểm thử tệp kết quả Excel. Không cần CSDL: npx tsx tests/excel.ts [nơi-ghi-tệp.xlsx]
import { writeFileSync } from 'node:fs';
import { moZip } from '../src/word/docx';
import { ngayExcel, taoXlsx } from '../src/excel/xlsx';
import { trangKetQua } from '../src/excel/ketQua';

let ok = 0, hong = 0;
const la = (ten: string, a: unknown, b: unknown) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { hong++; console.log(`✗ ${ten}\n   được:  ${JSON.stringify(a)}\n   cần:   ${JSON.stringify(b)}`); } };
const luc = (p: number) => new Date(2026, 11, 23, 8, p).toISOString();
const S = { an: 'An', binh: 'Bình', chi: '=HYPERLINK("http://x")\u0007 & <Chi> 🦉\ud800', dung: 'Dung' };
const quiz = { questions: [{ q: 'Câu dễ?', options: ['a', 'b'], answer: 0 }, { q: 'Câu khó?', options: ['x', 'y', 'z'], answer: 2 }] };
const sub = (id: string, task_id: string, cho: string[], answer: any, score: number | null, p: number, o: any = {}) => ({ id, task_id, submitted_for: cho, answer, score: score === null ? null : String(score), max_score: '10', status: score === null ? 'pending' : 'graded', feedback: null, created_at: luc(p), ...o });
const sc = (score: number, submission_id: string, source = 'individual') => ({ score, submission_id, source });
const hs = (id: string, ten: string, scores: any, o: any = {}) => { const t = Object.values(scores).reduce((a: number, e: any) => a + e.score, 0); return { id, display_name: ten, group_name: 'Nhóm 1', role: 'member', scores, total: t, individual: t, group_equal: 0, tagged: 0, chats: 0, ...o }; };
const d = {
  session: { title: 'Ôn tập / phân số', subject: 'Toán', class_name: '4A', started_at: luc(0) }, max: 40, pending_grading: 1,
  tasks: [
    { id: 't1', title: 'Trắc nghiệm', points: 10, scoring_mode: 'individual', type: 'quiz', station_name: 'Góc Khám phá', content: quiz },
    { id: 't2', title: 'Viết', points: 10, scoring_mode: 'individual', type: 'short_answer', station_name: 'Góc Viết', content: { prompt: 'Viết 1 câu' } },
    { id: 't3', title: 'Gấp giấy', points: 10, scoring_mode: 'group_equal', type: 'practice', station_name: 'Góc Thực hành', content: { prompt: 'Gấp', steps: ['b1', 'b2'] } },
    { id: 't4', title: 'Ảnh', points: 10, scoring_mode: 'group_equal', type: 'photo', station_name: 'Góc Sáng tạo', content: { prompt: 'Chụp' } },
  ],
  students: [
    hs('an', S.an, { t1: sc(7.5, 's2'), t2: sc(8.25, 's3'), t3: sc(5, 's5', 'group_equal') }, { role: 'leader', chats: 3 }),
    hs('binh', S.binh, { t1: sc(5, 's4'), t3: sc(5, 's5', 'group_equal') }), hs('chi', S.chi, { t1: sc(0, 's7') }), hs('dung', S.dung, {}, { group_name: null, role: null }),
  ],
  submissions: [
    sub('s1', 't1', ['an'], { choices: [1, 0] }, 0, 1), sub('s2', 't1', ['an'], { choices: [0, 2] }, 7.5, 2), sub('s3', 't2', ['an'], { text: '=1+1 là câu của em' }, 8.25, 3, { feedback: 'Em viết tốt' }),
    sub('s4', 't1', ['binh'], { choices: [0, null] }, 5, 4), sub('s5', 't3', ['an', 'binh'], { checked: [true, false], note: 'khó' }, 5, 5), sub('s6', 't2', ['binh'], { text: 'chờ' }, null, 6, { feedback: 'AI gợi ý' }), sub('s7', 't1', ['chi'], { choices: [0, 1] }, 0, 7),
  ],
};
const [diem, lam, tk] = trangKetQua(d);
const v = (o: any) => (o !== null && typeof o === 'object' ? o.v : o);
la('tên trang', [diem.ten, lam.ten, tk.ten], ['Bảng điểm', 'Bài làm', 'Thống kê câu hỏi']);
la('mọi dòng đủ cột', [diem, lam, tk].map((t) => new Set(t.dong.slice(3).map((r) => r.length)).size + ':' + (t.dong[3].length === t.rong.length)), ['1:true', '1:true', '1:true']);
la('dòng An', diem.dong[4].map(v), [1, 'An', 'Nhóm 1', 'Nhóm trưởng', 7.5, 8.25, 5, null, 20.75, 5.19, 20.75, 0, 0, 3]);
la('công thức', [(diem.dong[4][8] as any).f, (diem.dong[4][9] as any).f], ['IF(COUNT(E5:H5)=0,"",SUM(E5:H5))', 'IF(I5="","",ROUND(10*I5/40,2))']);
la('em vắng để trống', diem.dong[7].slice(4, 13).map(v), [null, null, null, null, '', '', null, null, null]); la('điểm 0 vẫn là 0', v(diem.dong[6][8]), 0);
const dong = (ten: string, nv: string) => lam.dong.slice(4).filter((r) => r[1] === ten && r[4] === nv);
la('An nộp 2 lần', dong('An', 'Trắc nghiệm').map((r) => [v(r[7]), v(r[8]), v(r[11]), v(r[13]), v(r[14])]), [[1, 'Không', 'B. b', 'Sai', 0], [1, 'Không', 'A. x', 'Sai', null], [2, 'Có', 'A. a', 'Đúng', 7.5], [2, 'Có', 'C. z', 'Đúng', null]]);
la('bỏ trống không thành A', dong('Bình', 'Trắc nghiệm').map((r) => [v(r[11]), v(r[13])]), [['A. a', 'Đúng'], ['', 'Bỏ trống']]);
la('nhận xét', v(dong('An', 'Viết')[0][16]), 'Em viết tốt'); la('chờ chấm: không lộ gợi ý AI, không có điểm', dong('Bình', 'Viết').map((r) => [v(r[13]), v(r[14]), v(r[16])]), [['Chờ chấm', null, '']]);
la('bài nhóm có ở cả hai em', ['An', 'Bình'].map((t) => v(dong(t, 'Gấp giấy')[0][11])), Array(2).fill('Xong 1/2 bước. Chưa làm: b2\nGhi chú của em: khó'));
la('thống kê', tk.dong.slice(4).map((r) => r.slice(5).map(v)), [[3, 3, 1, 0, 3, 0, null, null, null, ''], [3, 1, 1 / 3, 1, 0, 1, 1, null, null, 'Nên dạy lại']]);
la('giờ', Math.round((ngayExcel(new Date(2026, 11, 23, 12, 0)) % 1) * 24), 12); la('ngày', Math.floor(ngayExcel(new Date(2026, 11, 23, 12, 0))), 46379);

const tep = await taoXlsx([diem, lam, tk]); if (process.argv[2]) writeFileSync(process.argv[2], tep);
const lay = await moZip(tep.buffer as ArrayBuffer), sst = (await lay('xl/sharedStrings.xml'))!, s1 = (await lay('xl/worksheets/sheet1.xml'))!, s2 = (await lay('xl/worksheets/sheet2.xml'))!;
la('chữ lạ được làm sạch', [/[\u0000-\u0008\ud800-\udbff](?![\udc00-\udfff])/.test(sst), sst.includes('=HYPERLINK(&quot;http://x&quot;) &amp; &lt;Chi&gt; 🦉<')], [false, true]);
la('chữ của HS không thành công thức', [/<f>/.test(s2), (s1.match(/<f>/g) || []).length], [false, 8]); la('điểm là số', /<c r="E5" s="\d+"><v>7\.5<\/v>/.test(s1), true);
const rong = trangKetQua({ session: { title: 'Trống' }, tasks: [], students: [], submissions: [], max: 0, pending_grading: 0 }); la('phiên trống vẫn xuất được', (await taoXlsx(rong)).length > 1000, true);
console.log(`Excel: ${ok}/${ok + hong} đạt`); if (hong) process.exit(1);
