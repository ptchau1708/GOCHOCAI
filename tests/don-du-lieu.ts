// Kiểm thử dọn dữ liệu cũ + dữ liệu in PDF. Cần DATABASE_URL trỏ tới CSDL THỬ (đừng dùng CSDL thật).
// Thêm TEST_ADMIN_URL (chủ CSDL thử) để kiểm cả lúc kho đầy bị khoá ghi.
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import postgres from 'postgres';

Object.assign(process.env, { APP_URL: 'http://localhost:5184', APP_SECRET: 'x'.repeat(40), TEACHER_INVITE_CODE: 'MOI' });
const { handle } = await import('../server/handler.js');
const { sql, resetSql } = await import('../server/db.js');
const app = createServer((a, b) => void handle(a as any, b)).listen(5184);
let dat = 0, hong = 0;
const t = async (ten: string, f: () => Promise<void>) => { try { await f(); dat++; console.log('✔', ten); } catch (e: any) { hong++; console.log('✘', ten, '\n  ', e.message); } };
const api = async (p: string, tk?: string, body?: any, method?: string) => { const r = await fetch('http://localhost:5184' + p, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, j: await r.json() as any }; };
const ok = async (...a: Parameters<typeof api>) => { const r = await api(...a); assert.equal(r.status, 200, `${a[0]}: ${JSON.stringify(r.j)}`); return r.j; };
const anh = () => 'data:image/jpeg;base64,' + randomBytes(150_000).toString('base64');
const gv = async (ten: string) => (await ok('/api/auth/register', undefined, { email: `${randomUUID()}@example.test`, password: 'matkhau-thu-1', full_name: ten, invite_code: 'MOI' })).token as string;

/** Một phiên có 1 bài trắc nghiệm, 2 bài ảnh (1 đã chấm, 1 chờ chấm), tin nhắn và chat bot */
async function phien(T: string, ketThuc = true) {
  const lop = await ok('/api/teacher/classes', T, { name: 'Lớp ' + randomUUID().slice(0, 4) });
  await ok(`/api/teacher/classes/${lop.id}/students`, T, { text: 'An\nBình' });
  const { id } = await ok('/api/teacher/sessions', T, { title: 'Phiên', class_id: lop.id });
  const p = (title: string) => ({ title, type: 'photo', points: 10, scoring_mode: 'individual', content: { prompt: 'Chụp' } });
  await ok(`/api/teacher/sessions/${id}`, T, { title: 'Phiên', class_id: lop.id, stations: [{ name: 'g1', tasks: [{ title: 'Q', type: 'quiz', points: 10, scoring_mode: 'individual', content: { questions: [{ q: 'c', options: ['a', 'b'], answer: 0 }] } }, p('Ảnh 1'), p('Ảnh 2')] }, { name: 'g2', tasks: [] }] }, 'PUT');
  await ok(`/api/teacher/sessions/${id}/groups`, T, { count: 1, mode: 'random' }); await ok(`/api/teacher/sessions/${id}/open`, T, {}); await ok(`/api/teacher/sessions/${id}/start`, T, {});
  const live = await ok(`/api/teacher/sessions/${id}/live`, T), g = live.groups[0], [q, a1, a2] = (await ok(`/api/teacher/sessions/${id}`, T)).stations[0].tasks;
  let G = (await ok('/api/join/enter', undefined, { code: live.session.join_code, group_id: g.id })).token; G = (await ok('/api/me/switch', G, { student_id: g.members[0].id })).token;
  await ok('/api/me/submit', G, { task_id: q.id, answer: { choices: [0] } });
  const b1 = await ok('/api/me/submit', G, { task_id: a1.id, answer: { image: anh(), note: 'của em' } }), b2 = await ok('/api/me/submit', G, { task_id: a2.id, answer: { image: anh() } });
  await ok(`/api/teacher/submissions/${b1.submission_id}/grade`, T, { score: 8, feedback: 'Đẹp' });
  const db = sql(); const [st] = await db`select id from stations where session_id = ${id} order by order_num limit 1`;
  await db`insert into chat_messages (station_id, group_id, student_id, role, content) values (${st.id}, ${g.id}, ${g.members[0].id}, 'student', 'Gợi ý?'), (${st.id}, ${g.id}, ${g.members[0].id}, 'bot', 'Em đọc lại nhé')`;
  await ok(`/api/teacher/sessions/${id}/message`, T, { group_id: null, content: 'Cả lớp cố lên' }); await ok(`/api/teacher/sessions/${id}/message`, T, { group_id: g.id, content: 'Nhóm giỏi' });
  if (ketThuc) await ok(`/api/teacher/sessions/${id}/end`, T, {});
  return { id, b1: b1.submission_id as string, b2: b2.submission_id as string, em: g.members[0].id as string };
}
const diem = async (T: string, p: any) => { const s = (await ok(`/api/teacher/sessions/${p.id}/report`, T)).students.find((x: any) => x.id === p.em); return s.total; };

try {
  await sql()`update sessions set status = 'ended', ended_at = now() where status = 'running'`;   // CSDL thử còn phiên dở của bộ khác
  const T = await gv('Cô A'), T2 = await gv('Cô B'); const a = await phien(T), b = await phien(T), dang = await phien(T, false), cuaB = await phien(T2);

  await t('In PDF: chi tiết không kèm ảnh nặng nhưng báo có ảnh; ảnh lấy riêng từng bài', async () => {
    const d = await ok(`/api/teacher/sessions/${a.id}/report/details`, T); assert.ok(JSON.stringify(d).length < 20_000);
    assert.deepEqual(d.submissions.map((s: any) => s.has_image), [false, true, true]); assert.ok(d.tasks.every((x: any) => x.station_id));
    assert.match((await ok(`/api/teacher/submissions/${a.b1}/image`, T)).image, /^data:image\/jpeg/);
  });
  await t('In PDF: đủ tin nhắn cả lớp, nhóm và bot, đúng thứ tự', async () => {
    const m = await ok(`/api/teacher/sessions/${a.id}/report/messages`, T);
    assert.deepEqual(m.messages.map((x: any) => [x.content, !!x.group_id]), [['Cả lớp cố lên', false], ['Nhóm giỏi', true]]); assert.deepEqual(m.chats.map((x: any) => x.role), ['student', 'bot']); assert.equal(m.truncated, false);
  });
  await t('GV khác và người chưa đăng nhập không lấy được ảnh, tin nhắn', async () => {
    for (const p of [`/api/teacher/submissions/${a.b1}/image`, `/api/teacher/sessions/${a.id}/report/messages`]) { assert.equal((await api(p, T2)).status, 403); assert.equal((await api(p)).status, 401); }
    assert.equal((await api('/api/teacher/submissions/abc/image', T)).status, 404);
  });
  await t('Danh sách dọn: chỉ phiên đã kết thúc của chính mình, đếm đúng', async () => {
    const s = await ok('/api/teacher/storage', T); assert.deepEqual(s.sessions.map((x: any) => x.id).sort(), [a.id, b.id].sort());
    const x = s.sessions.find((y: any) => y.id === a.id); assert.deepEqual([x.submissions, x.pending, x.images, x.messages, x.unsent, x.old_images], [3, 1, 2, 4, 0, 1]); assert.ok(x.old_image_bytes < x.image_bytes); assert.ok(x.image_bytes > 300_000, String(x.image_bytes)); assert.ok(s.database_bytes > s.app_bytes && s.app_bytes > 0);
    assert.equal((await api('/api/teacher/storage')).status, 401);
  });
  await t('Không dọn được phiên của GV khác hay phiên đang học; có một phiên sai thì không xoá gì cả', async () => {
    for (const mode of ['media', 'all']) for (const id of [cuaB.id, dang.id, randomUUID()]) assert.equal((await api('/api/teacher/storage/clean', T, { mode, session_ids: [a.id, id] })).status, 400);
    for (const body of [{ mode: 'all', session_ids: [] }, { mode: 'all' }, { session_ids: [a.id] }, { mode: 'all', session_ids: ["x' or 1=1"] }]) assert.equal((await api('/api/teacher/storage/clean', T, body)).status, 400);
    assert.equal((await ok('/api/teacher/storage', T)).sessions.find((y: any) => y.id === a.id).images, 2); assert.ok((await ok(`/api/teacher/submissions/${cuaB.b1}/image`, T2)).image);
  });
  await t('Xoá ảnh và tin nhắn: giữ điểm, câu trả lời, nhận xét; giữ ảnh chưa chấm; phiên khác nguyên vẹn', async () => {
    assert.equal(await diem(T, a), 18);
    const r = await ok('/api/teacher/storage/clean', T, { mode: 'media', session_ids: [a.id, a.id] }); assert.deepEqual([r.sessions, r.images, r.messages, r.skipped], [1, 1, 4, 0]);
    assert.equal(r.compacted, false, 'đang có lớp học thì không dồn bảng');
    assert.equal(await diem(T, a), 18); assert.equal((await ok(`/api/teacher/submissions/${a.b1}/image`, T)).image, null); assert.ok((await ok(`/api/teacher/submissions/${a.b2}/image`, T)).image);
    const d = await ok(`/api/teacher/sessions/${a.id}/report/details`, T), x = d.submissions.find((s: any) => s.id === a.b1); assert.deepEqual([x.answer, x.feedback, x.has_image], [{ note: 'của em', image_deleted: true }, 'Đẹp', false]);
    assert.ok((await ok(`/api/teacher/submissions/${b.b1}/image`, T)).image); assert.equal((await ok(`/api/teacher/sessions/${b.id}/report/messages`, T)).chats.length, 2);
  });
  await t('Bấm lần nữa không hỏng gì', async () => { const r = await ok('/api/teacher/storage/clean', T, { mode: 'media', session_ids: [a.id] }); assert.deepEqual([r.images, r.messages], [0, 0]); });
  await t('Hết lớp đang học: dọn xong kho nhẹ đi thật', async () => {
    await ok(`/api/teacher/sessions/${dang.id}/end`, T, {});
    const r = await ok('/api/teacher/storage/clean', T, { mode: 'media', session_ids: [b.id, dang.id] }); assert.equal(r.compacted, true); assert.ok(r.freed_bytes > 300_000, String(r.freed_bytes)); assert.equal(await diem(T, b), 18);
  });
  await t('Xoá hẳn: còn điểm chưa gửi OPEN-EDU thì giữ lại, còn lại xoá sạch', async () => {
    const db = sql(); await db`insert into lti_outbox (kind, student_id, session_id, iss, client_id, url, body) values ('score', ${b.em}, ${b.id}, 'i', 'c', 'http://localhost:1', '{}')`;
    const r = await ok('/api/teacher/storage/clean', T, { mode: 'all', session_ids: [a.id, b.id] }); assert.deepEqual([r.sessions, r.skipped], [1, 1]);
    assert.equal((await db`select 1 from submissions where session_id = ${a.id}`).length, 0); assert.equal((await db`select 1 from sessions where id = ${b.id}`).length, 1); assert.equal((await db`select 1 from students where id = ${a.em}`).length, 1, 'không xoá học sinh');
    assert.equal((await db`select 1 from submissions where session_id = ${cuaB.id}`).length, 3, 'phiên GV khác còn nguyên');
  });
  if (process.env.TEST_ADMIN_URL) await t('Kho đầy, Supabase khoá ghi: vẫn dọn được', async () => {
    const ad = postgres(process.env.TEST_ADMIN_URL!, { max: 1 }); const ten = (await ad`select current_database() n`)[0].n;
    try {
      await ad.unsafe(`alter database "${ten}" set default_transaction_read_only = on`); resetSql(); await assert.rejects(sql()`update sessions set title = title`, /read-only/);
      const r = await ok('/api/teacher/storage/clean', T2, { mode: 'media', session_ids: [cuaB.id] }); assert.equal(r.images, 1); assert.equal(r.compacted, true); assert.ok(r.freed_bytes > 100_000);
    } finally { await ad.unsafe('set default_transaction_read_only = off'); await ad.unsafe(`alter database "${ten}" reset default_transaction_read_only`); await ad.end(); resetSql(); }
  });
} catch (e) { hong++; console.log('LỖI', e); }
console.log(`Dọn dữ liệu + PDF: ${dat}/${dat + hong} đạt`); app.close(); await sql().end(); process.exit(hong ? 1 : 0);
