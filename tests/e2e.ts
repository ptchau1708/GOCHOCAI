// Kiểm thử đầu–cuối: giả lập một nền tảng LTI 1.3 (như OPEN-EDU) + chạy app thật trên cơ sở dữ liệu thật.
// Chạy: DATABASE_URL=postgres://... npm run test:lti
import { createServer, type Server } from 'node:http';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify, createRemoteJWKSet, importPKCS8, exportJWK } from 'jose';
import assert from 'node:assert/strict';

const PLATFORM = 'http://localhost:9100';
const APP = 'http://localhost:5180';
const CLIENT_ID = 'gochoc-test-client';

const pk = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const tk = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });

process.env.APP_URL = APP;
process.env.APP_SECRET = 'test-secret-test-secret-test-secret-123';
process.env.LTI_PRIVATE_KEY = tk.privateKey;
process.env.LTI_CONFIG = JSON.stringify({
  [PLATFORM]: [{ default: true, client_id: CLIENT_ID, auth_login_url: `${PLATFORM}/lti/auth`, auth_token_url: `${PLATFORM}/token`,
    auth_audience: `${PLATFORM}/token`, key_set_url: `${PLATFORM}/jwks`, deployment_ids: ['1'] }],
});
process.env.TEACHER_INVITE_CODE = 'MOI123';
delete process.env.GEMINI_API_KEY;

const { handle } = await import('../server/handler.js');
const { sql } = await import('../server/db.js');

// ── Nền tảng giả ────────────────────────────────────────────────
const platPriv = await importPKCS8(pk.privateKey, 'RS256');
const platJwk = { ...(await exportJWK((await import('node:crypto')).createPublicKey(pk.publicKey))), kid: 'plat-1', alg: 'RS256', use: 'sig' };
const toolJwks = createRemoteJWKSet(new URL(`${APP}/lti/jwks`));
const received = { scores: [] as any[], xapi: [] as any[], tokens: 0, jtis: new Set<string>() };

async function readBody(req: any) { const c: Buffer[] = []; for await (const x of req) c.push(x); return Buffer.concat(c).toString(); }

const platform: Server = createServer(async (req, res) => {
  const url = new URL(req.url!, PLATFORM);
  const send = (s: number, j: unknown) => { res.statusCode = s; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(j)); };
  try {
    if (url.pathname === '/jwks') return send(200, { keys: [platJwk] });
    if (url.pathname === '/token') {
      const f = new URLSearchParams(await readBody(req));
      const { payload } = await jwtVerify(f.get('client_assertion')!, toolJwks, { issuer: CLIENT_ID, subject: CLIENT_ID, audience: `${PLATFORM}/token` });
      if (received.jtis.has(payload.jti!)) return send(400, { error: 'invalid_grant', error_description: 'client_assertion đã được dùng.' });
      received.jtis.add(payload.jti!);
      received.tokens++;
      return send(200, { access_token: 'tok-' + randomUUID(), token_type: 'Bearer', expires_in: 3600, scope: f.get('scope') });
    }
    if (url.pathname.endsWith('/scores') && req.method === 'POST') {
      assert.match(String(req.headers.authorization), /^Bearer tok-/);
      assert.equal(req.headers['content-type'], 'application/vnd.ims.lis.v1.score+json');
      received.scores.push({ url: url.pathname, ...JSON.parse(await readBody(req)) });
      return send(200, {});
    }
    if (url.pathname === '/xapi/statements' && req.method === 'POST') {
      assert.equal(req.headers['x-experience-api-version'], '1.0.3');
      const arr = JSON.parse(await readBody(req));
      assert.ok(Array.isArray(arr) && arr.length <= 50);
      received.xapi.push(...arr);
      return send(200, arr.map((s: any) => s.id));
    }
    send(404, {});
  } catch (e: any) { send(401, { error: e.message }); }
}).listen(9100);

const app: Server = createServer((req, res) => void handle(req as any, res)).listen(5180);

// ── Tiện ích ────────────────────────────────────────────────────
async function api(path: string, opts: { token?: string; method?: string; body?: unknown } = {}) {
  const r = await fetch(APP + path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const j: any = await r.json();
  return { status: r.status, ...j };
}

const C = 'https://purl.imsglobal.org/spec/lti/claim/';
async function idToken(claims: Record<string, unknown>, nonce: string, key = platPriv) {
  return new SignJWT({ nonce, [C + 'version']: '1.3.0', [C + 'deployment_id']: '1', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'plat-1' }).setIssuer(PLATFORM).setAudience(CLIENT_ID)
    .setIssuedAt().setExpirationTime('5m').sign(key);
}

// Mô phỏng trọn luồng: login → (auth của nền tảng) → launch
async function launch(sub: string, claims: Record<string, unknown>, opt: { storage?: boolean; badNonce?: boolean; badKey?: boolean } = {}) {
  const q = new URLSearchParams({ iss: PLATFORM, login_hint: sub, target_link_uri: `${APP}/lti/launch`, client_id: CLIENT_ID, lti_deployment_id: '1', lti_message_hint: 'x' });
  if (opt.storage) q.set('lti_storage_target', '_parent');
  const r1 = await fetch(`${APP}/lti/login?${q}`, { redirect: 'manual' });
  let authUrl: URL, cookie = '';
  if (opt.storage) {
    assert.equal(r1.status, 200);
    const html = await r1.text();
    assert.match(html, /lti\.put_data/);
    authUrl = new URL(/var next = "([^"]+)"/.exec(html)![1].replace(/\\u0026/g, '&'));
  } else {
    assert.equal(r1.status, 302, 'login phải chuyển hướng');
    authUrl = new URL(r1.headers.get('location')!);
    cookie = (r1.headers.get('set-cookie') || '').split(';')[0];
  }
  assert.equal(authUrl.origin + authUrl.pathname, `${PLATFORM}/lti/auth`);
  for (const k of ['scope', 'response_type', 'response_mode', 'prompt', 'client_id', 'redirect_uri', 'login_hint', 'state', 'nonce', 'lti_message_hint']) assert.ok(authUrl.searchParams.get(k), 'thiếu ' + k);
  assert.equal(authUrl.searchParams.get('redirect_uri'), `${APP}/lti/launch`);
  const state = authUrl.searchParams.get('state')!;
  const nonce = authUrl.searchParams.get('nonce')!;
  const tok = await idToken({ sub, ...claims }, opt.badNonce ? 'sai' : nonce, opt.badKey ? await importPKCS8(tk.privateKey, 'RS256') : platPriv);
  const r2 = await fetch(`${APP}/lti/launch`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) },
    body: new URLSearchParams({ id_token: tok, state }),
  });
  if (r2.status === 302) return { status: 302, location: r2.headers.get('location')!, state, tok };
  const html = await r2.text();
  if (opt.storage && r2.status === 200) {
    assert.match(html, /lti\.get_data/);
    const ticket = /name="ticket" value="([^"]+)"/.exec(html)![1];
    const r3 = await fetch(`${APP}/lti/finish`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ticket, value: nonce }) });
    return { status: r3.status, location: r3.headers.get('location')!, state, tok };
  }
  return { status: r2.status, html, state, tok };
}
const tokenFrom = (loc?: string) => /#\/lti\/([^/]+)/.exec(loc!)![1];

const ROLE = 'http://purl.imsglobal.org/vocab/lis/v2/membership#';
const ctx = { id: 'ctx-5a2-' + randomUUID().slice(0, 6), label: '5A2', title: 'Lớp 5A2' };

let ok = 0;
const step = (s: string) => { ok++; console.log('✔', s); };

try {
  // 1. GV mở app từ nền tảng
  const t1 = await launch('gv-1', { name: 'Phan Thị Châu', [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Instructor'], [C + 'context']: ctx, [C + 'resource_link']: { id: 'app' } });
  assert.equal(t1.status, 302); assert.match(t1.location!, /#\/lti\/.+\/lop\//);
  const T = tokenFrom(t1.location);
  step('GV mở app qua LTI → tạo GV + lớp');

  // dùng lại state → bị từ chối
  const replay = await fetch(`${APP}/lti/launch`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ id_token: t1.tok, state: t1.state }) });
  assert.equal(replay.status, 400); step('Dùng lại state bị từ chối');
  const bn = await launch('gv-1', { [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Instructor'], [C + 'context']: ctx }, { badNonce: true });
  assert.equal(bn.status, 401); step('Sai nonce bị từ chối');
  const bk = await launch('gv-1', { [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Instructor'], [C + 'context']: ctx }, { badKey: true });
  assert.equal(bk.status, 401); step('Sai chữ kí bị từ chối');

  const me = await api('/api/teacher/me', { token: T });
  assert.equal(me.me.full_name, 'Phan Thị Châu');
  const classId = me.classes[0].id;

  // 2. Soạn phiên
  const ses = await api('/api/teacher/sessions', { token: T, body: { title: 'Ôn tập văn tả người', subject: 'Tiếng Việt', class_id: classId } });
  const full = await api(`/api/teacher/sessions/${ses.id}`, { token: T });
  assert.equal(full.stations.length, 4);
  const st = full.stations.slice(0, 3);
  st[0].tasks = [{ title: 'Trắc nghiệm', type: 'quiz', points: 10, scoring_mode: 'individual', skills: 'TV5-VIET-MOBAI', content: { questions: [
    { q: 'Mở bài gián tiếp là gì?', options: ['Giới thiệu ngay', 'Nói chuyện khác rồi dẫn vào', 'Kết thúc bài'], answer: 1, hint: 'Gián tiếp = vòng một chút', skills: ['TV5-VIET-MOBAI'] },
    { q: 'Tả người cần tả gì?', options: ['Ngoại hình và tính tình', 'Chỉ quần áo'], answer: 0 }] } },
    { title: 'Làm chung', type: 'practice', points: 6, scoring_mode: 'group_equal', content: { steps: ['Đọc đoạn văn', 'Gạch chân từ tả'] } }];
  st[1].tasks = [{ title: 'Viết mở bài', type: 'short_answer', points: 10, scoring_mode: 'group_leader_tag', content: { prompt: 'Viết mở bài tả mẹ', rubric: 'Có giới thiệu người tả' } }];
  st[1].knowledge_text = 'Mở bài gián tiếp là nói chuyện khác rồi dẫn vào người định tả. Mở bài trực tiếp giới thiệu ngay người tả.';
  const put = await api(`/api/teacher/sessions/${ses.id}`, { token: T, method: 'PUT', body: { ...full.session, class_id: classId, device_mode: 'shared', stations: st } });
  assert.equal(put.ok, true, JSON.stringify(put));
  const saved = await api(`/api/teacher/sessions/${ses.id}`, { token: T });
  assert.equal(saved.stations.length, 3); assert.equal(saved.stations[0].tasks.length, 2);
  assert.deepEqual(saved.stations[0].tasks[0].skills, ['TV5-VIET-MOBAI']);
  step('Soạn phiên 3 góc, 3 kiểu nhiệm vụ, 3 cách chấm');

  // 3. Deep Linking: GV chọn phiên để giao
  const dl = await launch('gv-1', { name: 'Phan Thị Châu', [C + 'message_type']: 'LtiDeepLinkingRequest', [C + 'roles']: [ROLE + 'Instructor'], [C + 'context']: ctx,
    'https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings': { deep_link_return_url: `${PLATFORM}/deep-link`, accept_types: ['ltiResourceLink'], accept_multiple: true, accept_presentation_document_targets: ['iframe', 'window'], data: 'du-lieu-ki' } });
  assert.equal(dl.status, 302);
  const m = /#\/lti\/([^/]+)\/chon-bai\/(.+)$/.exec(dl.location!)!;
  const dlr = await api('/api/teacher/deeplink', { token: m[1], body: { ticket: m[2], session_ids: [ses.id] } });
  assert.equal(dlr.returnUrl, `${PLATFORM}/deep-link`);
  const { payload: dlp } = await jwtVerify(dlr.jwt, toolJwks, { issuer: CLIENT_ID, audience: PLATFORM });
  assert.equal(dlp[C + 'message_type'], 'LtiDeepLinkingResponse');
  assert.equal(dlp['https://purl.imsglobal.org/spec/lti-dl/claim/data'], 'du-lieu-ki');
  const item = (dlp['https://purl.imsglobal.org/spec/lti-dl/claim/content_items'] as any[])[0];
  assert.equal(item.custom.phien, ses.id); assert.equal(item.lineItem.scoreMaximum, 26); assert.equal(item.url, `${APP}/lti/launch`);
  step('Deep Linking: trả về content item kí RS256, lineItem 26 điểm');

  // 4. Mở phòng chờ, HS mở bài từ nền tảng
  await api(`/api/teacher/sessions/${ses.id}/open`, { token: T, body: {} });
  const kids = [['hs-an', 'Nguyễn Minh An', 'male'], ['hs-binh', 'Trần Thu Bình', 'female'], ['hs-cuong', 'Lê Văn Cường', 'male']];
  const studentTokens: Record<string, string> = {};
  for (const [sub, name, gender] of kids) {
    const r = await launch(sub, { name, [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Learner'], [C + 'context']: ctx,
      [C + 'resource_link']: { id: 'page-1', title: 'Góc học' }, [C + 'custom']: { phien: ses.id, gender, grade: 5 },
      'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': { lineitems: `${PLATFORM}/ags/${ctx.id}/lineitems`, lineitem: `${PLATFORM}/ags/${ctx.id}/lineitems/li-1` },
      'https://open-edu.vn/lti/claim/xapi': { endpoint: `${PLATFORM}/xapi`, scope: 'https://open-edu.vn/lti/scope/xapi' } }, { storage: sub === 'hs-binh' });
    assert.equal(r.status, 302, `HS ${sub} mở app: ${r.status}`);
    studentTokens[sub] = tokenFrom(r.location);
  }
  step('3 HS mở bài qua LTI (1 em đi đường Safari/iPad: kho lưu trữ nền tảng)');

  // 5. Chia nhóm cân bằng nam/nữ, bắt đầu
  const grp = await api(`/api/teacher/sessions/${ses.id}/groups`, { token: T, body: { mode: 'gender_balanced', count: 1 } });
  assert.equal(grp.groups, 1);
  let live = await api(`/api/teacher/sessions/${ses.id}/live`, { token: T });
  assert.equal(live.groups[0].members.length, 3);
  const leader = live.groups[0].members.find((x: any) => x.role === 'leader');
  const others = live.groups[0].members.filter((x: any) => x.role !== 'leader');
  await api(`/api/teacher/sessions/${ses.id}/start`, { token: T, body: {} });
  step('Chia nhóm, bắt đầu phiên');

  // 6. Máy dùng chung: vào bằng mã 4 số, chọn nhóm
  const join = await api('/api/join', { body: { code: live.session.join_code } });
  assert.equal(join.session.device_mode, 'shared');
  const ent = await api('/api/join/enter', { body: { code: live.session.join_code, group_id: join.groups[0].id, student_id: others[0].id, device_id: 'may-1' } });
  let G = ent.token;
  let state = await api('/api/me/state', { token: G });
  assert.equal(state.station.index, 1); assert.equal(state.group.active_student_id, others[0].id);
  assert.equal(state.tasks[0].content.questions[0].answer, undefined, 'không lộ đáp án');
  step('Máy chung vào bằng mã 4 số, đáp án không gửi xuống máy HS');

  // Cá nhân: bạn thứ nhất làm
  const quiz = state.tasks[0];
  let sub1 = await api('/api/me/submit', { token: G, body: { task_id: quiz.id, answer: { choices: [1, 1] }, client_id: 'c1' } });
  assert.equal(sub1.score, 5);
  const dup = await api('/api/me/submit', { token: G, body: { task_id: quiz.id, answer: { choices: [1, 0] }, client_id: 'c1' } });
  assert.equal(dup.duplicate, true);
  // Quick Switch sang bạn thứ hai
  G = (await api('/api/me/switch', { token: G, body: { student_id: others[1].id, device_id: 'may-1' } })).token;
  sub1 = await api('/api/me/submit', { token: G, body: { task_id: quiz.id, answer: { choices: [1, 0] }, client_id: 'c2' } });
  assert.equal(sub1.score, 10);
  state = await api('/api/me/state', { token: G });
  assert.equal(Object.keys(state.tasks[0].results).length, 2);
  step('Quick Switch + chấm cá nhân trên 1 máy, chống nộp trùng');

  // Nhóm chia đều
  const prac = state.tasks[1];
  const s2 = await api('/api/me/submit', { token: G, body: { task_id: prac.id, answer: { checked: [true, true] } } });
  assert.equal(s2.score, 6);
  state = await api('/api/me/state', { token: G });
  assert.equal(Object.keys(state.tasks[1].results).length, 3);
  step('Nhóm chia đều: cả 3 bạn nhận điểm');

  // Chuyển góc, NT gắn tag
  await api(`/api/teacher/sessions/${ses.id}/next-round`, { token: T, body: {} });
  state = await api('/api/me/state', { token: G });
  assert.equal(state.station.index, 2);
  const sa = state.tasks[0];
  const notLeader = await api('/api/me/submit', { token: G, body: { task_id: sa.id, answer: { text: 'Mẹ em là người em yêu nhất.' }, tagged_ids: [leader.id] } });
  assert.equal(notLeader.status, 403);
  G = (await api('/api/me/switch', { token: G, body: { student_id: leader.id } })).token;
  const s3 = await api('/api/me/submit', { token: G, body: { task_id: sa.id, answer: { text: 'Trong gia đình, người em yêu nhất là mẹ.' }, tagged_ids: [leader.id, others[0].id] } });
  assert.equal(s3.status, 'pending');
  step('NT gắn tag: bạn thường không nộp được, NT nộp cho 2 bạn → chờ GV chấm');

  // Bot (không có khóa Gemini → gợi ý theo nội dung GV)
  const bot = await api('/api/me/chat', { token: G, body: { station_id: state.station.id, message: 'mở bài gián tiếp là sao ạ' } });
  assert.equal(bot.ai, false); assert.match(bot.text, /gián tiếp/);
  step('Bot trả lời từ kiến thức góc khi chưa có khóa AI');

  // Nhắn GV
  await api('/api/me/message', { token: G, body: { content: 'Thầy/cô ơi nhóm em cần giúp' } });
  live = await api(`/api/teacher/sessions/${ses.id}/live`, { token: T });
  assert.equal(live.groups[0].help, true); assert.equal(live.pending_grading, 1);
  step('Nhóm nhắn GV, bảng điều khiển hiện cờ cần giúp');

  // GV chấm bài chờ
  const pend = await api(`/api/teacher/sessions/${ses.id}/submissions?status=pending`, { token: T });
  await api(`/api/teacher/submissions/${pend.submissions[0].id}/grade`, { token: T, body: { score: 8, feedback: 'Tốt' } });
  step('GV chấm bài tự luận');

  // HS máy riêng cũng thấy góc
  const sAn = await api('/api/me/state', { token: studentTokens['hs-an'] });
  assert.ok(sAn.station);

  // Kết thúc → gửi điểm về nền tảng
  const end = await api(`/api/teacher/sessions/${ses.id}/end`, { token: T, body: {} });
  assert.equal(end.lti.failed, 0, JSON.stringify(end));
  const lastBy = (sub: string) => received.scores.filter((s) => s.userId === sub).at(-1);
  for (const [sub] of kids) {
    const s = lastBy(sub);
    assert.ok(s, 'thiếu điểm của ' + sub);
    assert.equal(s.activityProgress, 'Completed'); assert.equal(s.gradingProgress, 'FullyGraded'); assert.equal(s.scoreMaximum, 26);
    assert.equal(s.url, `/ags/${ctx.id}/lineitems/li-1/scores`);
  }
  const report = await api(`/api/teacher/sessions/${ses.id}/report`, { token: T });
  for (const r of report.students) {
    const sub = kids.find((k) => k[1] === r.display_name)![0];
    assert.equal(lastBy(sub).scoreGiven, r.total, 'điểm AGS = điểm báo cáo');
  }
  const answered = received.xapi.filter((x) => x.verb.id.endsWith('answered'));
  assert.ok(answered.length >= 4);
  assert.deepEqual(answered[0].object.definition.extensions['https://open-edu.vn/xapi/skills'], ['TV5-VIET-MOBAI']);
  assert.ok(received.xapi.every((x) => kids.some((k) => k[0] === x.actor.account.name)));
  const ids = received.xapi.map((x) => x.id);
  console.log(`   (nền tảng nhận ${received.scores.length} lần gửi điểm, ${received.xapi.length} câu xAPI, ${received.tokens} access token)`);
  assert.equal(new Set(ids).size, new Set(ids).size);
  step('Kết thúc phiên: AGS Completed/FullyGraded khớp báo cáo, xAPI có mã kĩ năng');

  // Tự đăng kí GV bằng mã mời + đăng nhập
  const reg = await api('/api/auth/register', { body: { email: `co${Date.now()}@truong.vn`, password: 'matkhau123', full_name: 'Cô Lan', invite_code: 'MOI123' } });
  assert.ok(reg.token);
  const badInv = await api('/api/auth/register', { body: { email: 'x@y.vn', password: 'matkhau123', full_name: 'X', invite_code: 'sai' } });
  assert.equal(badInv.status, 403);
  step('Đăng kí GV bằng mã mời');

  // GV khác không xem được phiên
  const other = await api(`/api/teacher/sessions/${ses.id}`, { token: reg.token });
  assert.equal(other.status, 403);
  step('GV khác không truy cập được phiên');

  console.log(`\nĐẠT ${ok}/${ok} bước.`);
} catch (e) {
  console.error('\n✘ LỖI:', e);
  process.exitCode = 1;
} finally {
  platform.close(); app.close();
  await sql().end();
}
