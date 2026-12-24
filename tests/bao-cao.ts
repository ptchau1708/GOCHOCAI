// Thử phần tính toán của trang kết quả và chữ trong tệp Excel, không cần CSDL. Chạy: npx tsx tests/bao-cao.ts
import assert from 'node:assert/strict';
import * as R from '../src/teacher/baoCao';
import { taoXlsx } from '../src/excel/xlsx';
import { moZip } from '../src/word/docx';

let pass = 0, fail = 0;
const t = async (name: string, fn: () => unknown) => { try { await fn(); pass++; console.log('  ✔', name); } catch (e: any) { fail++; console.log('  ✘', name, '→', e.message); } };
const q = (cau: string, answer: number) => ({ q: cau, options: ['a', 'b', 'c'], answer });
const tasks = [{ id: 'q', title: 'Đố', type: 'quiz', points: 10, station_id: 'g1', station_name: 'Góc 1', content: { questions: [q('Dễ', 0), q('Khó', 1), q('Khó nhất', 2)] } }, { id: 'v', title: 'Viết', type: 'short_answer', points: 10, station_id: 'g1', station_name: 'Góc 1', content: {} }, { id: 'a', title: 'Ảnh', type: 'photo', points: 5, station_id: 'g2', station_name: 'Góc 2', content: {} }];
const bai = (id: string, task_id: string, ai: string[], answer: any, status = 'graded') => ({ id, task_id, submitted_for: ai, answer, status });
const em = (id: string, total: number, scores: any = {}, lti = false) => ({ id, display_name: id, total, scores, lti });
const d = { max: 25, tasks, submissions: [bai('b1', 'q', ['An'], { choices: [0, 0, 0] }), bai('b0', 'q', ['An'], { choices: [1, 1, 1] }), bai('b2', 'q', ['Bình'], { choices: [0, 1, null] }), bai('b3', 'q', ['Chi'], { choices: [0, 2, 1] }), bai('b4', 'v', ['An'], { text: 'x' }, 'pending')],
  students: [em('An', 3.33, { q: { score: 3.33, submission_id: 'b1' } }, true), em('Bình', 6.67, { q: { score: 6.67, submission_id: 'b2' } }), em('Chi', 5, { q: { score: 5, submission_id: 'b3' } }), em('Dung', 0)] };

await t('Tóm tắt lớp: em chưa nộp không kéo điểm trung bình xuống', () => {
  const r = R.tomTatLop(d); assert.equal(r.co.length, 3); assert.deepEqual(r.vang.map((s: any) => s.id), ['Dung']); assert.equal(R.soVn(r.tb!), '5'); assert.equal(r.noi, 1);
  assert.equal(R.tomTatLop({ ...d, submissions: [] }).tb, null);
});
await t('Câu nên dạy lại: chỉ câu dưới một nửa, khó nhất trước, theo bài được tính điểm', () => {
  assert.deepEqual(R.cauKho(d).map((c) => [c.q.q, c.dung, c.luot]), [['Khó nhất', 0, 3], ['Khó', 1, 3]]); assert.deepEqual(R.cauKho({ ...d, submissions: [] }), []);
  assert.deepEqual(R.cauKho({ ...d, students: d.students.slice(0, 1) }), [], 'một bài sai thì chưa nói là nhiều em sai');
});
await t('Từng em: đúng góc, đúng trạng thái, đúng câu sai, dùng bài được tính điểm chứ không phải bài nộp sau', () => {
  const v = R.viecCuaEm(d, d.students[0]); assert.deepEqual(v.map((g) => [g.ten, g.viec.map((x) => x.tt)]), [['Góc 1', ['xong', 'cho']], ['Góc 2', ['chua']]]);
  assert.deepEqual(v[0].viec[0].sai.map((x) => [x.cau, x.chon]), [[2, 0], [3, 0]]); assert.deepEqual(R.viecCuaEm(d, d.students[1])[0].viec[0].sai.map((x) => x.chon), [null]);
  assert.equal(R.soViecXong(d, d.students[0]), 2); assert.equal(R.soViecXong(d, d.students[3]), 0);
});
await t('Tiêu đề bảng gộp đúng theo góc', () => assert.deepEqual(R.cotGoc(tasks).map((g) => [g.ten, g.n]), [['Góc 1', 2], ['Góc 2', 1]]));
await t('Excel: giữ biểu tượng, bỏ kí tự hỏng, không dùng kiểu viết iPad cũ không hiểu', async () => {
  const tep = await taoXlsx([{ ten: 'T', dong: [['🦉 Cú\ud800 và\udc00\u0001 <b>']], rong: [10], dongTieuDe: 1 }]);
  const doc = await moZip(new Uint8Array(tep).buffer), chu = `${await doc('xl/worksheets/sheet1.xml')}${await doc('xl/sharedStrings.xml')}`;
  assert.ok(chu.includes('🦉 Cú và &lt;b&gt;'), 'chữ trong tệp'); assert.ok(!chu.includes('\ufffd'));
  const { readdirSync, readFileSync } = await import('node:fs'); const xau: string[] = [];
  for (const f of readdirSync('src', { recursive: true }) as string[]) if (/\.tsx?$/.test(f) && /\/[^/\n]*\(\?<[!=][^\n]*\/[gimsuy]*/.test(readFileSync('src/' + f, 'utf8').replace(/^\s*\/\/.*$/gm, ''))) xau.push(f);
  assert.deepEqual(xau, []);
});
console.log(`\n${pass} đạt, ${fail} lỗi`); process.exit(fail ? 1 : 0);
