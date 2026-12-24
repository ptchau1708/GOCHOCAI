// Thử phần tính toán của màn hình lên lớp, không cần CSDL. Chạy: npx tsx tests/lop.ts
import assert from 'node:assert/strict';
import * as L from '../src/teacher/lop';

let pass = 0, fail = 0;
const t = (name: string, fn: () => void) => { try { fn(); pass++; console.log('  ✔', name); } catch (e: any) { fail++; console.log('  ✘', name, '→', e.message); } };
const g = (id: string, o: any = {}) => ({ id, name: id, emoji: '🐯', start_offset: 2, help: false, help_at: null, finished_all: false, progress: { done: 0, total: 2 }, members: [], ...o });

t('Nhóm cần giúp lên đầu, chờ lâu nhất trước; nhóm khác giữ chỗ', () => {
  const ds = [g('a'), g('b', { help: true, help_at: '2026-01-01T08:05:00Z' }), g('c'), g('d', { help: true, help_at: '2026-01-01T08:01:00Z' })];
  assert.deepEqual(L.xepNhom(ds).map((x) => x.id), ['d', 'b', 'a', 'c']);
});
t('Lời nhắn chỉ hiện khi thuộc đúng lần gọi giúp này', () => {
  const m = [{ group_id: 'a', from_teacher: false, content: 'Máy bị lỗi', created_at: '2026-01-01T08:00:00Z' }, { group_id: 'b', from_teacher: false, content: 'khác', created_at: '2026-01-01T08:00:01Z' }, { group_id: 'a', from_teacher: true, content: 'cô', created_at: '2026-01-01T08:00:01Z' }];
  assert.equal(L.loiGoi(g('a', { help: true, help_at: '2026-01-01T08:00:01Z' }), m), 'Máy bị lỗi');
  assert.equal(L.loiGoi(g('a', { help: true, help_at: '2026-01-01T08:09:00Z' }), m), null); assert.equal(L.loiGoi(g('a'), m), null);
  assert.equal(L.choBaoLau('2026-01-01T08:00:00Z', '2026-01-01T08:00:40Z'), 'vừa gọi'); assert.equal(L.choBaoLau('2026-01-01T08:00:00Z', '2026-01-01T08:03:10Z'), 'chờ 3 phút');
});
t('Nhóm còn dở việc; em chưa có nhóm', () => {
  assert.deepEqual(L.nhomDangDo([g('a'), g('b', { progress: { done: 2, total: 2 } }), g('c', { finished_all: true })]).map((x) => x.id), ['a']);
  assert.deepEqual(L.chuaCoNhom([{ id: '1' }, { id: '2' }], [g('a', { members: [{ id: '2' }] })]), [{ id: '1' }]);
});
t('Đổi nhóm, đổi vai trò: không mất bạn nào, mỗi nhóm một nhóm trưởng, giữ góc bắt đầu', () => {
  const ds = [g('a', { members: [{ id: '1', role: 'leader' }, { id: '2', role: 'member' }] }), g('b', { members: [{ id: '3', role: 'leader' }] })];
  const c = L.doiNhom(ds, '1', { nhom: 'b' }); assert.deepEqual(c.map((x) => x.members), [[{ student_id: '2', role: 'member' }], [{ student_id: '3', role: 'leader' }, { student_id: '1', role: 'member' }]]); assert.equal(c[0].start_offset, 2);
  assert.deepEqual(L.doiNhom(ds, '2', { vai: 'leader' })[0].members, [{ student_id: '1', role: 'member' }, { student_id: '2', role: 'leader' }]);
  assert.equal(L.doiNhom(ds, '9', { nhom: 'a' })[0].members.length, 3);
});
t('Mức điểm bấm nhanh', () => { assert.deepEqual(L.mucDiem(10), [10, 8, 6, 4]); assert.deepEqual(L.mucDiem(1), [1, 0.5]); assert.deepEqual(L.mucDiem(5), [5, 4, 3, 2]); });
console.log(`\n${pass} đạt, ${fail} lỗi`); process.exit(fail ? 1 : 0);
