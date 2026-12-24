// Thử phần giữ bài đang làm dở và cách tính trạng thái việc của học sinh, không cần CSDL.
// Chạy: npx tsx tests/hoc-sinh.ts
import assert from 'node:assert/strict';

const kho = () => { const m = new Map<string, string>(); return { m, day: false, getItem: (k: string) => m.get(k) ?? null, setItem(k: string, v: string) { if (this.day) throw new Error('QuotaExceededError'); m.set(k, String(v)); }, removeItem: (k: string) => void m.delete(k) }; };
const L = kho(), S = kho();
const def = (k: string, v: unknown) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
def('localStorage', L); def('sessionStorage', S); def('window', { addEventListener() {} });
const N = await import('../src/student/nhap'), V = await import('../src/student/viec'), D = await import('../src/student/doc'), H = await import('../server/khen'), P = await import('../src/student/Profile');

let pass = 0, fail = 0;
function t(name: string, fn: () => void) {
  L.day = S.day = false;
  for (const ses of ['S1', 'S2']) for (const n of N.dsNhap(ses)) N.xoaNhap(n.ses, n.task.id, n.chu);
  L.m.clear(); S.m.clear();
  try { fn(); pass++; console.log('  ✔', name); } catch (e: any) { fail++; console.log('  ✘', name, '→', e.message); }
}
const viec = (o: any = {}) => ({ id: 'T1', title: 'Việc', type: 'quiz', points: 10, scoring_mode: 'individual', content: {}, results: {}, submissions: [], ...o });
const nhap = (o: any = {}) => ({ ses: 'S1', chu: 'an', at: 0, task: viec(), ...o });

t('Đổi bạn: bài của mỗi em để riêng, bài nhóm thì dùng chung', () => {
  N.luuNhap(nhap({ text: 'bài của An' })); N.luuNhap(nhap({ chu: 'binh', text: 'bài của Bình' }));
  assert.equal(N.layNhap('S1', 'T1', 'an')!.text, 'bài của An'); assert.equal(N.layNhap('S1', 'T1', 'binh')!.text, 'bài của Bình');
  assert.equal(N.chuCua(viec(), 'an', 'G'), 'an');
  assert.equal(N.chuCua(viec({ scoring_mode: 'group_equal' }), 'an', 'G'), N.chuCua(viec({ scoring_mode: 'group_leader_tag' }), 'binh', 'G'));
});
t('Chưa làm gì hoặc xoá hết chữ thì không coi là bài dở', () => {
  N.luuNhap(nhap({ text: '  ', choices: [null, null], checked: [false] })); assert.equal(N.layNhap('S1', 'T1', 'an'), null);
  N.luuNhap(nhap({ text: 'a' })); N.luuNhap(nhap({ text: '' })); assert.equal(N.dsNhap('S1').length, 0);
  N.luuNhap(nhap({ choices: [null, 0] })); assert.ok(N.layNhap('S1', 'T1', 'an'), 'chọn đáp án A (số 0) vẫn là đã làm');
});
t('Nộp xong thì xoá cả chữ lẫn ảnh', () => {
  N.luuNhap(nhap({ img: 'data:x', note: 'n' })); assert.equal(N.layNhap('S1', 'T1', 'an')!.img, 'data:x');
  N.xoaNhap('S1', 'T1', 'an'); assert.equal(N.layNhap('S1', 'T1', 'an'), null); assert.equal(S.m.size, 0); assert.equal(L.m.size, 0);
});
t('Ảnh không nằm trong localStorage để dành chỗ cho hàng đợi nộp bài', () => {
  N.luuNhap(nhap({ img: 'data:ANH-NANG' })); assert.ok(![...L.m.values()].join().includes('ANH-NANG'));
});
t('Bộ nhớ trình duyệt đầy: vẫn giữ được bản mới nhất trong trang', () => {
  N.luuNhap(nhap({ text: 'cũ' })); L.day = S.day = true; N.luuNhap(nhap({ text: 'mới', img: 'data:y' }));
  const n = N.layNhap('S1', 'T1', 'an')!; assert.equal(n.text, 'mới'); assert.equal(n.img, 'data:y');
  L.day = S.day = false; N.luuNhap(nhap({ text: 'mới hơn' })); assert.equal(N.layNhap('S1', 'T1', 'an')!.text, 'mới hơn'); assert.match([...L.m.values()].join(), /mới hơn/);
});
t('Chỉ hiện bài dở của đúng buổi học, bài quá 12 giờ thì dọn', () => {
  N.luuNhap(nhap({ text: 'a' })); N.luuNhap(nhap({ ses: 'S2', text: 'b' })); assert.equal(N.dsNhap('S1').length, 1);
  const x = JSON.parse(L.m.get('gochoc_nhap')!); x['S1|T1|an'].at -= 13 * 3600_000; L.m.set('gochoc_nhap', JSON.stringify(x));
  assert.equal(N.dsNhap('S1').length, 0); assert.equal(N.dsNhap('S2').length, 1);
});
t('Trạng thái: chỉ tính bài của chính em với việc cá nhân', () => {
  const v = viec({ submissions: [{ for: ['binh'], status: 'pending' }] });
  assert.equal(V.trangThai(v, 'an'), 'chua'); assert.equal(V.trangThai(v, 'binh'), 'cho-cham');
  assert.equal(V.trangThai({ ...v, scoring_mode: 'group_equal' }, 'an'), 'cho-cham');
  assert.equal(V.trangThai(viec({ results: { an: { score: 5, max: 10 } } }), 'an'), 'xong');
  assert.equal(V.trangThai(viec(), 'an', { nhap: true }), 'dang-do'); assert.equal(V.trangThai(viec(), 'an', { nhap: true, choGui: true }), 'cho-gui');
});
t('Việc tiếp theo: ưu tiên bài dở; bạn kế tiếp: vòng từ bạn đang cầm máy', () => {
  assert.equal(V.viecTiep([{ t: 'a', tt: 'chua' }, { t: 'b', tt: 'dang-do' }]), 'b'); assert.equal(V.viecTiep([{ t: 'a', tt: 'xong' }, { t: 'b', tt: 'cho-cham' }]), null);
  const ban = ['an', 'binh', 'chi'].map((id) => ({ id })), v = viec({ results: { chi: { score: 1, max: 10 } } });
  assert.equal(V.banTiep(v, ban, 'an')!.id, 'binh'); assert.equal(V.banTiep(v, ban, 'binh')!.id, 'an'); assert.equal(V.banTiep(v, ban, 'binh', (id) => id === 'an'), null);
  assert.equal(V.banTiep(viec({ scoring_mode: 'group_equal' }), ban, 'an'), null);
});
t('Sao, số kiểu Việt Nam, đọc chỗ trống', () => {
  assert.deepEqual([V.soSao(10, 10), V.soSao(5, 10), V.soSao(0, 10)], [3, 2, 1]);
  assert.equal(V.soDep('6.67'), '6,7'); assert.equal(V.soDep(10), '10'); assert.equal(D.loiDoc('Quê hương là ____ ngọt'), 'Quê hương là chỗ trống ngọt');
});
t('Huy hiệu: đạt đúng mốc, mục tiêu gần nhất hiện trước, đủ hết thì thôi', () => {
  const k = { xp: 99, sessions: 1, tasks: 9, full: 0, leads: 0, chats: 0 };
  assert.deepEqual(H.daDat(H.tinhHuyHieu(k)).map((b: any) => b.id), ['buoi-1']);
  assert.equal(P.sapDat(H.tinhHuyHieu(k))!.id, 'diem-100');
  const du = H.tinhHuyHieu({ xp: 500, sessions: 5, tasks: 10, full: 1, leads: 1, chats: 20 }); assert.equal(H.daDat(du).length, du.length); assert.equal(P.sapDat(du), null);
  assert.equal(new Set(du.map((b: any) => b.id)).size, du.length);
});
console.log(`\n${pass} đạt, ${fail} lỗi`); process.exit(fail ? 1 : 0);
