// Thử phần tính toán của trang soạn bài và xem thử, không cần CSDL. Chạy: npx tsx tests/soan-bai.ts
import assert from 'node:assert/strict';
import { gradePractice, gradeQuiz } from '../server/scoring';
import * as B from '../src/teacher/baiDay';

let pass = 0, fail = 0;
const t = (name: string, fn: () => void) => { try { fn(); pass++; console.log('  ✔', name); } catch (e: any) { fail++; console.log('  ✘', name, '→', e.message); } };
const cau = (q: string, options: string[], answer = 0) => ({ q, options, answer, hint: '', skills: [] });
const quiz = (...questions: any[]) => ({ ...B.viecMoi('quiz'), title: 'Đố vui', content: { questions } });

t('Bài mới: 4 góc, đủ mã riêng, nhắc đặt tên và chọn lớp', () => {
  const d = B.baiMoi(); assert.equal(new Set(d.stations.map((s) => s._k)).size, 4);
  assert.deepEqual(B.xemLai(d).filter((x) => x.buoc === 1).length, 2); assert.equal(B.xemLai(d).filter((x) => x.trong).length, 4);
});
t('Chỉ rõ chỗ chưa đủ trong từng loại nhiệm vụ', () => {
  assert.deepEqual(B.loiViec(quiz(cau('', ['a', 'b']), cau('x', ['a', '']), cau('x', ['', 'b', 'c'], 0), cau('x', ['a', 'b', ''], 1))), ['câu 1 chưa có nội dung', 'câu 2 cần ít nhất 2 lựa chọn', 'câu 3 chưa chọn đáp án đúng']);
  assert.deepEqual(B.loiViec(quiz()), ['chưa có câu hỏi']); assert.deepEqual(B.loiViec(B.viecMoi('photo')), ['chưa có đề bài']); assert.deepEqual(B.loiViec(B.viecMoi('practice')), ['chưa có bước nào']);
  assert.deepEqual(B.loiViec({ ...B.viecMoi('short_answer'), content: { prompt: 'Viết' } }), []);
});
t('Đếm câu gõ dở sẽ mất khi rời trang, không đếm câu còn trắng', () => {
  assert.equal(B.soCauDo({ stations: [{ tasks: [quiz(cau('', ['', '']), cau('Dở', ['a', '']), cau('Đủ', ['a', 'b'])), B.viecMoi('photo')] }] }), 1);
});
t('Gắn mã máy chủ đúng chỗ dù thầy cô vừa đổi thứ tự, xoá, thêm', () => {
  const gui = B.danhMa([{ name: 'A', tasks: [B.viecMoi('quiz'), B.viecMoi('photo')] }, { name: 'B', tasks: [] }]);
  const nay = [{ ...B.gocMoi('Mới', '🌱') }, gui[1], { ...gui[0], name: 'A sửa', tasks: [gui[0].tasks[1]] }];
  const r = B.ganMa(nay, gui, [{ id: 'ma-a', tasks: ['v1', 'v2'] }, { id: 'ma-b', tasks: [] }]);
  assert.deepEqual(r.map((s) => [s.name, s.id]), [['Mới', undefined], ['B', 'ma-b'], ['A sửa', 'ma-a']]); assert.equal(r[2].tasks[0].id, 'v2');
});
t('Bỏ góc trống nhưng luôn giữ ít nhất 2 góc, không bỏ góc đã có lời dặn', () => {
  const co = { ...B.gocMoi('Có', '📖'), tasks: [B.viecMoi('photo')] }, dan = { ...B.gocMoi('Dặn', '📖'), description: 'Đọc bài' }, tr = () => B.gocMoi('Trống', '📖');
  assert.deepEqual(B.boGocTrong([co, tr(), dan, tr()]).map((s) => s.name), ['Có', 'Dặn']); assert.deepEqual(B.boGocTrong([co, tr(), tr()]).map((s) => s.name), ['Có', 'Trống']);
});
t('Xem thử: học sinh chỉ thấy câu đủ, không lộ đáp án, chấm giống máy chủ', () => {
  const v = quiz(cau('1', ['', 'đúng', 'sai'], 1), cau('dở', ['a']), cau('2', ['a', 'b', 'c'], 2), cau('3', ['a', 'b'], 0));
  const nd: any = B.noiDungHs(v); assert.equal(nd.questions.length, 3); assert.ok(!JSON.stringify(nd).includes('answer'));
  const daLuu = { questions: [{ answer: 0 }, { answer: 2 }, { answer: 0 }] };
  for (const choices of [[0, 2, 0], [1, 2, null], [null, null, null]]) { const a: any = B.chamThu(v, { choices }), b = gradeQuiz(daLuu, choices, 10); assert.equal(a.score, b.score); assert.deepEqual(a.result.detail.map((x: any) => x.correct), b.detail.map((x: any) => x.correct)); }
  const p = { ...B.viecMoi('practice'), points: 5, content: { steps: ['a', '', 'b', 'c'] } }; assert.equal(B.chamThu(p, { checked: [true, false, true] }).score, gradePractice({ steps: ['a', 'b', 'c'] }, [true, false, true], 5).score);
  assert.equal(B.chamThu(B.viecMoi('photo'), {}).status, 'pending');
});
t('Dòng tóm tắt nhiệm vụ', () => { assert.equal(B.tomTat(quiz(cau('1', ['a', 'b']), cau('2', ['a', 'b']))), 'Trắc nghiệm · 2 câu · 10 điểm'); assert.equal(B.tomTat(B.viecMoi('photo')), 'Chụp ảnh bài làm · 10 điểm'); });
console.log(`\n${pass} đạt, ${fail} lỗi`); process.exit(fail ? 1 : 0);
