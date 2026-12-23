// Kiểm thử đọc tệp Word → góc học. Không cần CSDL: npx tsx tests/word.ts [tệp.docx…]
import { existsSync, readFileSync } from 'node:fs';
import { docWord } from '../src/word/docx';
import { bocTach, chiaDeu, thieuDapAn, type Goc } from '../src/word/bocTach';
import { taoDocx, zip, type DoanVao } from '../scripts/taoDocx';

const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const doc = async (ds: DoanVao[], ten = 'tep.docx') => bocTach(await docWord(ab(taoDocx(ds))), ten);
let ok = 0, hong = 0;
const la = (ten: string, a: unknown, b: unknown) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { hong++; console.log(`✗ ${ten}\n   được:  ${JSON.stringify(a)}\n   cần:   ${JSON.stringify(b)}`); } };
const cau = (st: Goc[]) => st.flatMap((s) => s.tasks).filter((t) => t.type === 'quiz').flatMap((t) => t.content.questions);
const ans = (st: Goc[]) => cau(st).map((q: any) => q.answer);

if (process.argv.length > 2) { for (const f of process.argv.slice(2)) console.log(JSON.stringify(bocTach(await docWord(ab(readFileSync(f))), f.split(/[\\/]/).pop()), null, 1)); process.exit(0); }

{ // 1. Kế hoạch góc đầy đủ
  const k = await doc([
    { r: ['ÔN TẬP PHÂN SỐ'], kieu: 'Title' }, 'Môn: Toán   Lớp: 4', 'Thời gian mỗi góc: 12 phút',
    { r: ['Góc 1: Khám phá'], kieu: 'H1' }, 'Hướng dẫn: Các em đọc kĩ rồi làm bài.', 'Làm việc theo cặp.', 'Kiến thức: Phân số gồm tử số và mẫu số.', '1. Tử số viết trên.', '2. Mẫu số viết dưới.',
    'Nhiệm vụ 1: Chọn đáp án đúng (Trắc nghiệm, 20 điểm)', 'Kĩ năng: T4-PS-1',
    'Câu 1: Phân số nào bằng 1/2?', { r: ['A. 2/3'] }, { r: [{ t: 'B. 2/4', u: true }] }, 'C. 3/4', 'Gợi ý: Nhân cả tử và mẫu với 2.',
    'Câu 2. Mẫu số của 3/5 là:', 'A. 3\tB. 5\tC. 8', 'Đáp án: B',
    { r: ['Góc 2: Thực hành'], kieu: 'H1' }, 'Nhiệm vụ 1: Gấp giấy (Thực hành, 10 điểm, cả nhóm)', 'Yêu cầu: Gấp giấy chỉ phân số 3/4.', 'Các bước:', '1. Gấp đôi tờ giấy.', '2. Gấp đôi lần nữa.', '- Tô màu 3 phần.',
    'Nhiệm vụ 2: Nộp sản phẩm (Chụp ảnh, nhóm trưởng)', 'Chụp tờ giấy nhóm em vừa tô.',
    { r: ['Góc 3: Sáng tạo'], kieu: 'H1' }, 'Nhiệm vụ 1: Viết đề toán (Tự luận, 10 điểm)', 'Đề bài: Em hãy viết một đề toán có phân số.', '1. Nêu tình huống.', '2. Nêu câu hỏi.', 'Tiêu chí: Đủ dữ kiện (5đ); đúng chính tả (5đ)', 'Bài mẫu: Mẹ có 3/4 cái bánh…',
  ]);
  la('tên bài', k.title, 'Ôn tập phân số'); la('môn', k.subject, 'Toán'); la('khối', k.grade, 4); la('phút', k.minutes, 12);
  la('3 góc', k.stations.map((s) => s.name), ['Góc Khám phá', 'Góc Thực hành', 'Góc Sáng tạo']);
  la('biểu tượng', k.stations.map((s) => s.emoji), ['🔍', '✋', '🎨']);
  la('hướng dẫn', k.stations[0].description, 'Các em đọc kĩ rồi làm bài.\nLàm việc theo cặp.');
  la('kiến thức', k.stations[0].knowledge_text, 'Phân số gồm tử số và mẫu số.\n1. Tử số viết trên.\n2. Mẫu số viết dưới.');
  const t = k.stations[0].tasks[0]; la('nhiệm vụ 1', [k.stations[0].tasks.length, t.title, t.type, t.points, t.scoring_mode, t.skills], [1, 'Chọn đáp án đúng', 'quiz', 20, 'individual', ['T4-PS-1']]);
  la('câu 1', t.content.questions[0], { q: 'Phân số nào bằng 1/2?', options: ['2/3', '2/4', '3/4'], answer: 1, hint: 'Nhân cả tử và mẫu với 2.', skills: [] });
  la('câu 2 một dòng', t.content.questions[1], { q: 'Mẫu số của 3/5 là:', options: ['3', '5', '8'], answer: 1, hint: '', skills: [] });
  const [p, a] = k.stations[1].tasks; la('thực hành', [p.type, p.scoring_mode, p.content], ['practice', 'group_equal', { prompt: 'Gấp giấy chỉ phân số 3/4.', steps: ['Gấp đôi tờ giấy.', 'Gấp đôi lần nữa.', 'Tô màu 3 phần.'] }]);
  la('chụp ảnh', [a.title, a.type, a.scoring_mode, a.content.prompt], ['Nộp sản phẩm', 'photo', 'group_leader_tag', 'Chụp tờ giấy nhóm em vừa tô.']);
  const v = k.stations[2].tasks; la('tự luận', [v.length, v[0].type, v[0].content], [1, 'short_answer', { prompt: 'Em hãy viết một đề toán có phân số.\n1. Nêu tình huống.\n2. Nêu câu hỏi.', rubric: 'Đủ dữ kiện (5đ); đúng chính tả (5đ)', sample: 'Mẹ có 3/4 cái bánh…' }]);
  la('không cảnh báo', [k.canhBao, k.chuaDung], [[], []]);
}
{ // 2. Các cách đánh dấu đáp án
  const pa = (f: object): DoanVao[] => ['A. một', { r: ['B. hai'] }, { r: [{ t: 'C. ba', ...f }] }, 'D. bốn'];
  const k = await doc(['PHIẾU BÀI TẬP', 'Câu 1. Gạch chân?', ...pa({ u: true }), 'Câu 2. Đậm?', ...pa({ b: true }), 'Câu 3. Đỏ?', ...pa({ mau: 'FF0000' }), 'Câu 4. Tô nền?', ...pa({ nen: 'yellow' }),
    'Câu 5. Dấu sao?', 'A. một', '*B. hai', 'C. ba', 'Câu 6. Ghi chữ đúng?', 'A. một', 'B. hai', 'C. ba (Đúng)', 'Câu 7. Chỉ gạch chân chữ cái?', { r: [{ t: 'A', u: true }, '. một'] }, 'B. hai',
    'Câu 8. Tô hết thì không tính?', { r: [{ t: 'A. một', b: true }] }, { r: [{ t: 'B. hai', b: true }] }, 'Câu 9. Chọn dòng dưới', 'A. một', 'B. hai', 'Chọn B', 'Câu 10. Đáp án bằng chữ', 'A. một', 'B. hai', 'Đáp án đúng là: hai',
    { r: ['Câu 11. Cả một dòng? A. một  ', { t: 'B. hai', u: true }, '  C. ba'] }]);
  la('đáp án', ans(k.stations), [2, 2, 2, 2, 1, 2, 0, -1, 1, 1, 1]);
  la('bỏ dấu', [cau(k.stations)[4].options[1], cau(k.stations)[5].options[2]], ['hai', 'ba']); la('thiếu 1', thieuDapAn(k.stations), 1); la('không góc', k.coGoc, false);
}
{ // 3. Số tự động của Word + bảng đáp án
  const n = (t: string, l: number): DoanVao => ({ r: [t], num: [1, l] });
  const k = await doc([{ r: ['Đề ôn'], giua: true }, n('Thủ đô nước ta?', 0), n('Huế', 1), n('Hà Nội', 1), n('2 + 2 = ?', 0), n('4', 1), n('5', 1), 'BẢNG ĐÁP ÁN', { bang: [['Câu', '1', '2'], ['Đáp án', 'B', 'A']] }]);
  la('số tự động', cau(k.stations).map((q: any) => [q.q, q.options, q.answer]), [['Thủ đô nước ta?', ['Huế', 'Hà Nội'], 1], ['2 + 2 = ?', ['4', '5'], 0]]);
  const k2 = await doc(['Đề', { r: ['Con gì gáy?'], num: [2, 0] }, { r: ['Mèo'], num: [4, 0] }, { r: ['Gà'], num: [4, 0] }, { r: ['Con gì sủa?'], num: [2, 0] }, { r: ['Chó'], num: [5, 0] }, { r: ['Vịt'], num: [5, 0] }, 'Đáp án: 1B, 2A']);
  la('A. đếm lại', cau(k2.stations).map((q: any) => [q.options, q.answer]), [[['Mèo', 'Gà'], 1], [['Chó', 'Vịt'], 0]]);
}
{ // 4. Đề có phần trắc nghiệm và tự luận
  const k = await doc(['ĐỀ KIỂM TRA', 'I. TRẮC NGHIỆM (6 điểm)', 'Câu 1 (1 điểm). Số lớn nhất?', 'A. 1   B. 9   C. 5', 'Câu 2: Trái Đất quay quanh Mặt Trời. (Đ/S)', 'Đáp án: Đúng', 'II. TỰ LUẬN (4 điểm)', 'Câu 3 (2 điểm). Tính:', 'a) 12 + 5', 'b) 20 - 7', 'Câu 4 (2 điểm). Lan có 5 cái kẹo.', 'Hỏi thêm 3 cái là mấy?', 'Đáp án: 8 cái kẹo', 'ĐÁP ÁN', '1. B']);
  const s = k.stations.flatMap((y) => y.tasks);
  la('loại', s.map((t) => t.type), ['quiz', 'short_answer', 'short_answer']); la('trắc nghiệm', ans(k.stations), [1, 0]);
  la('điểm', s.map((t) => t.points), [6, 2, 2]); la('ý a b', s[1].content.prompt, 'Tính:\na) 12 + 5\nb) 20 - 7');
  la('lời văn', [s[2].content.prompt, s[2].content.sample], ['Lan có 5 cái kẹo.\nHỏi thêm 3 cái là mấy?', '8 cái kẹo']);
  const c = chiaDeu(k, 3); la('không góc nào trống', chiaDeu(k, 4).map((x) => x.tasks.length), [1, 1, 1, 1]); la('chia đều giữ đủ', [c.length, cau(c).length, c.flatMap((x) => x.tasks).filter((t) => t.type !== 'quiz').length], [3, 2, 2]);
}
{ // 5. Công thức, bảng, ảnh, chữ bị xoá, xuống dòng Shift+Enter
  const ps = (a: string, b: string) => `<m:oMath><m:f><m:num><m:r><m:t>${a}</m:t></m:r></m:num><m:den><m:r><m:t>${b}</m:t></m:r></m:den></m:f></m:oMath>`;
  const k = await doc(['Góc 1: Đọc', 'Kiến thức: Bảng đơn vị', { bang: [['km', 'm'], ['1', '1000']] }, 'Nhiệm vụ 1: Tính (trắc nghiệm)', { r: ['Câu 1. Tính 1', { t: '', xml: ps('3', '4') }, ' + x', { t: '', xml: '<m:oMath><m:sSup><m:e><m:r><m:t>y</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:oMath>' }] }, 'A. 1\nB. 2\nC. 3', 'Đáp án: C',
    { xml: '<w:p><w:del><w:r><w:delText>Câu 9. chữ đã xoá</w:delText></w:r></w:del><w:r><w:drawing/></w:r></w:p>' }, 'Góc 2: Viết', 'Nhiệm vụ 1: Viết câu', 'Viết 2 câu tả con mèo.']);
  la('phân số', cau(k.stations)[0].q, 'Tính 1 3/4 + xy²'); la('3 dòng', [cau(k.stations)[0].options, cau(k.stations)[0].answer], [['1', '2', '3'], 2]);
  la('bảng', k.stations[0].knowledge_text, 'Bảng đơn vị\nkm | m\n1 | 1000'); la('báo ảnh', k.canhBao.length, 1); la('tự luận mặc định', k.stations[1].tasks[0].type, 'short_answer');
}
{ // 6. Dấu tổ hợp (gõ trên máy Mac) vẫn nhận; hình học không bị nhầm là góc học
  const k = await doc(['Góc 1: Khám phá'.normalize('NFD'), 'Câu 1. Góc vuông bằng?'.normalize('NFD'), 'A. 90 độ', 'B. 45 độ', 'Góc 2: Vẽ', 'Góc vuông là góc 90 độ.', 'Góc nhọn bé hơn góc vuông']);
  la('NFD', [k.stations.length, cau(k.stations).length], [2, 1]);
  const h = await doc(['HÌNH HỌC', 'Góc vuông', 'Góc 90 độ là góc vuông.', 'Câu 1. Góc nào lớn nhất?', 'A. Góc tù', 'B. Góc nhọn']); la('không nhầm góc hình học', h.coGoc, false);
}
{ // 7. Vượt giới hạn
  const d: DoanVao[] = ['Đề dài']; for (let i = 1; i <= 40; i++) d.push(`Câu ${i}. Hỏi ${i}?`, 'A. x', 'B. y', 'Đáp án: A');
  const k = await doc(d); la('40 câu', k.stations[0].tasks.map((t) => t.content.questions.length), [15, 15, 10]);
  const c = chiaDeu(k, 4); la('chia 4 góc', c.map((s) => cau([s]).length), [10, 10, 10, 10]); la('đúng thứ tự', cau(c)[10].q, 'Hỏi 11?');
}
{ // 8. Tệp hỏng: báo lỗi tiếng Việt dễ hiểu
  const loi = async (b: Buffer) => docWord(ab(b)).then(() => '', (e: Error) => e.message);
  la('.doc cũ', /đời cũ/.test(await loi(Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(600)]))), true);
  la('không phải Word', /không phải tệp Word/.test(await loi(Buffer.from('chỉ là chữ thường thôi, không phải tệp zip gì cả'))), true);
  la('zip khác', /không phải tệp Word/.test(await loi(zip({ 'a.txt': 'x' })), ), true); la('rỗng', /trống/.test(await loi(Buffer.alloc(0))), true);
  la('tệp không có chữ', (await doc([''])).stations.length, 0);
}
{ // 10. Đầu trang đề thật, dòng chấm, bảng đáp án lệch với phần gạch chân
  const k = await doc(['TRƯỜNG TIỂU HỌC HOA SEN', 'Họ và tên: ………………… Lớp: 5A', 'PHIẾU ÔN TẬP CUỐI TUẦN', 'Bài 1: 5 + 5 = ?', { r: [{ t: 'A. 10', u: true }] }, 'B. 11', 'Bài 2: 1 giờ bằng bao nhiêu phút?', 'A. 60', 'B. 100', 'Bài 3: Giải toán', 'Lan có 3 bông hoa…', '……………………………', '_______________', 'Đáp án: 1-B; 2-A']);
  la('bỏ đầu trang', [k.title, k.grade], ['Phiếu ôn tập cuối tuần', 5]); la('bảng đáp án thắng', [ans(k.stations), k.canhBao.length], [[1, 0], 1]);
  la('bỏ dòng chấm', k.stations[0].tasks[1].content.prompt, 'Giải toán\nLan có 3 bông hoa…'); la('không sót', k.chuaDung, []);
}
{ // 11. Mỗi góc đánh số câu lại từ 1, đáp án ghi ngay trong góc; góc trống vẫn giữ
  const k = await doc(['Bài: Cây cối', 'TRẠM 1: QUAN SÁT (8 phút)', 'Câu 1. Lá màu gì?', 'A. Xanh', 'B. Đỏ', 'Đáp án: A', 'TRẠM 2: GÓC THỰC HÀNH', 'Câu 1. Rễ ở đâu?', 'a) Trên cây', 'b) Dưới đất', 'Đáp án: b', 'Trạm 3. Thư giãn']);
  la('trạm', [k.title, k.minutes, k.stations.map((s) => s.name), ans(k.stations)], ['Cây cối', 8, ['Góc Quan sát', 'Góc thực hành', 'Góc Thư giãn'], [0, 1]]);
}
const mau = new URL('../public/mau-goc-hoc.docx', import.meta.url);
if (existsSync(mau)) { // 9. Tệp mẫu phát cho thầy/cô phải đọc trọn vẹn
  const k = bocTach(await docWord(ab(readFileSync(mau))), 'mau.docx');
  la('mẫu', [k.coGoc, k.stations.length, thieuDapAn(k.stations), k.canhBao, k.chuaDung], [true, 4, 0, [], []]);
  la('mẫu đủ 4 loại', [...new Set(k.stations.flatMap((s) => s.tasks.map((t) => t.type)))].sort(), ['photo', 'practice', 'quiz', 'short_answer']);
}
console.log(`Đọc Word: ${ok}/${ok + hong} đạt`); if (hong) process.exit(1);
