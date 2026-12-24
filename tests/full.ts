// Bộ thử nghiệm đầy đủ: bảo mật, LTI (đúng và sai), luân chuyển, 3 cách chấm, chấm lại, giới hạn, tải đồng thời.
// Chạy: DATABASE_URL=postgres://... npx tsx tests/full.ts
import { createServer, type Server } from 'node:http';
import { generateKeyPairSync, randomUUID, createPublicKey } from 'node:crypto';
import { SignJWT, jwtVerify, createRemoteJWKSet, importPKCS8, exportJWK } from 'jose';
import assert from 'node:assert/strict';

const PLATFORM = 'http://localhost:9101';
const APP = 'http://localhost:5181';
const CLIENT_ID = 'gochoc-full';
const kp = () => generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const pk = kp(), tk = kp(), evil = kp();

process.env.APP_URL = APP;
process.env.APP_SECRET = 'full-secret-full-secret-full-secret-xyz';
process.env.LTI_PRIVATE_KEY = tk.privateKey;
process.env.LTI_CONFIG = JSON.stringify({
  [PLATFORM]: [{ default: true, client_id: CLIENT_ID, auth_login_url: `${PLATFORM}/lti/auth`, auth_token_url: `${PLATFORM}/token`,
    auth_audience: `${PLATFORM}/token`, key_set_url: `${PLATFORM}/jwks`, deployment_ids: ['1'] }],
});
process.env.TEACHER_INVITE_CODE = 'MOI';
delete process.env.GEMINI_API_KEY;
process.env.OPENEDU_ISSUER = PLATFORM;
process.env.OPENEDU_LOGIN_URL = 'https://openedu-hocopenlms.vercel.app/ung-dung/gochoc-ai';

const { handle } = await import('../server/handler.js');
// Kết nối riêng của bộ thử: kết nối của app được thay mới sau vài giây nghỉ
const { sql } = await import('../server/db.js');
const db = (await import('postgres')).default(process.env.DATABASE_URL!, { prepare: false, max: 2 });

// ── Nền tảng giả (có thể bật lỗi) ──────────────────────────────
const platPriv = await importPKCS8(pk.privateKey, 'RS256');
const evilPriv = await importPKCS8(evil.privateKey, 'RS256');
const platJwk = { ...(await exportJWK(createPublicKey(pk.publicKey))), kid: 'p1', alg: 'RS256', use: 'sig' };
const toolJwks = createRemoteJWKSet(new URL(`${APP}/lti/jwks`));
const P = { scores: [] as any[], xapi: [] as any[], tokens: 0, failAgs: false, jtis: new Set<string>() };
const rb = async (req: any) => { const c: Buffer[] = []; for await (const x of req) c.push(x); return Buffer.concat(c).toString(); };
const platform: Server = createServer(async (req, res) => {
  const url = new URL(req.url!, PLATFORM);
  const send = (s: number, j: unknown) => { res.statusCode = s; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(j)); };
  try {
    if (url.pathname === '/jwks') return send(200, { keys: [platJwk] });
    if (url.pathname === '/token') {
      const f = new URLSearchParams(await rb(req));
      const { payload } = await jwtVerify(f.get('client_assertion')!, toolJwks, { issuer: CLIENT_ID, subject: CLIENT_ID, audience: `${PLATFORM}/token` });
      if (P.jtis.has(payload.jti!)) return send(400, { error: 'invalid_grant' });
      P.jtis.add(payload.jti!); P.tokens++;
      return send(200, { access_token: 'tok-' + randomUUID(), token_type: 'Bearer', expires_in: 3600, scope: f.get('scope') });
    }
    if (url.pathname.endsWith('/scores')) {
      if (P.failAgs) return send(503, { error: 'bảo trì' });
      P.scores.push({ url: url.pathname, ...JSON.parse(await rb(req)) }); return send(200, {});
    }
    if (url.pathname === '/xapi/statements') { const a = JSON.parse(await rb(req)); P.xapi.push(...a); return send(200, a.map((s: any) => s.id)); }
    send(404, {});
  } catch (e: any) { send(401, { error: e.message }); }
}).listen(9101);
// Giả lập Vercel: mỗi yêu cầu có địa chỉ mạng riêng nếu đặt header X-Test-Ip
const app: Server = createServer((req, res) => void handle(req as any, res)).listen(5181);

async function api(path: string, o: { t?: string | null; method?: string; body?: unknown; ip?: string } = {}) {
  const r = await fetch(APP + path, {
    method: o.method || (o.body !== undefined ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': o.ip || '10.0.0.1', ...(o.t ? { authorization: `Bearer ${o.t}` } : {}) },
    body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
  });
  const text = await r.text();
  let j: any = {}; try { j = JSON.parse(text); } catch { j = { html: text }; }
  return { status: r.status, ...j };
}

const C = 'https://purl.imsglobal.org/spec/lti/claim/';
const ROLE = 'http://purl.imsglobal.org/vocab/lis/v2/membership#';
async function idToken(claims: Record<string, any>, nonce: string, o: { key?: any; aud?: string; iss?: string; exp?: string | number } = {}) {
  return new SignJWT({ nonce, [C + 'version']: '1.3.0', [C + 'deployment_id']: '1', ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'p1' }).setIssuer(o.iss || PLATFORM).setAudience(o.aud || CLIENT_ID)
    .setIssuedAt().setExpirationTime(o.exp || '5m').sign(o.key || platPriv);
}
async function login(extra: Record<string, string> = {}) {
  const q = new URLSearchParams({ iss: PLATFORM, login_hint: 'x', target_link_uri: `${APP}/lti/launch`, client_id: CLIENT_ID, ...extra });
  return fetch(`${APP}/lti/login?${q}`, { redirect: 'manual' });
}
async function launch(sub: string, claims: Record<string, any>, o: { storage?: boolean; tok?: (n: string) => Promise<string>; finishValue?: (n: string) => string } = {}) {
  const r1 = await login(o.storage ? { lti_storage_target: '_parent' } : {});
  let auth: URL, cookie = '';
  if (o.storage) { const h = await r1.text(); auth = new URL(JSON.parse(/var next = ("[^"]+")/.exec(h)![1])); }
  else { auth = new URL(r1.headers.get('location')!); cookie = (r1.headers.get('set-cookie') || '').split(';')[0]; }
  const state = auth.searchParams.get('state')!, nonce = auth.searchParams.get('nonce')!;
  const tok = o.tok ? await o.tok(nonce) : await idToken({ sub, ...claims }, nonce);
  const r2 = await fetch(`${APP}/lti/launch`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams({ id_token: tok, state }) });
  if (r2.status === 302) return { status: 302, loc: r2.headers.get('location')!, state, tok, nonce };
  const html = await r2.text();
  if (o.storage && r2.status === 200) {
    const ticket = /name="ticket" value="([^"]+)"/.exec(html)![1];
    const val = o.finishValue ? o.finishValue(nonce) : nonce;
    const r3 = await fetch(`${APP}/lti/finish`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ticket, value: val }) });
    return { status: r3.status, loc: r3.headers.get('location') || '', state, tok, nonce, ticket, html: await r3.text() };
  }
  return { status: r2.status, loc: '', html, state, tok, nonce };
}
const tokenOf = (loc: string) => /#\/lti\/([^/]+)/.exec(loc)![1];
const noticeOf = (loc: string) => decodeURIComponent(/#\/thong-bao\/(.+)$/.exec(loc)?.[1] || '');

// ── Bộ đếm kết quả ─────────────────────────────────────────────
const results: { group: string; name: string; ok: boolean; err?: string }[] = [];
let group = '';
async function t(name: string, fn: () => Promise<void>) {
  try { await fn(); results.push({ group, name, ok: true }); console.log('  ✔', name); }
  catch (e: any) { results.push({ group, name, ok: false, err: e.message }); console.log('  ✘', name, '→', e.message); }
}
const G = (g: string) => { group = g; console.log('\n■ ' + g); };

const ctx = { id: 'lop-' + randomUUID().slice(0, 8), title: 'Lớp 5A2' };
const ctxB = { id: 'lop-' + randomUUID().slice(0, 8), title: 'Lớp 5A3' };
const ags = (li: string) => ({ 'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': { lineitems: `${PLATFORM}/ags/${ctx.id}/lineitems`, lineitem: `${PLATFORM}/ags/${ctx.id}/lineitems/${li}` },
  'https://open-edu.vn/lti/claim/xapi': { endpoint: `${PLATFORM}/xapi` } });
const teacherClaims = (c = ctx) => ({ name: 'Cô Châu', [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Instructor'], [C + 'context']: c });

let T = '', T2 = '', classId = '', sesId = '', joinCode = '', obsCode = '';
const kids: Record<string, string> = {};   // sub -> token
const kidIds: Record<string, string> = {}; // sub -> student id

try {
  // ═══════════════════ 1. LTI: mở app đúng và sai ═══════════════════
  G('1. LTI 1.3 — mở app (đúng và sai)');
  await t('GV mở app từ nền tảng → tạo GV + lớp', async () => {
    const r = await launch('gv-chau', teacherClaims());
    assert.equal(r.status, 302); assert.match(r.loc, /\/lop\//); T = tokenOf(r.loc);
    classId = /\/lop\/([^/]+)/.exec(r.loc)![1];
  });
  await t('Nền tảng chưa khai (iss lạ) → từ chối ở /lti/login', async () => {
    const r = await fetch(`${APP}/lti/login?iss=https://evil.example&login_hint=x&target_link_uri=${APP}/lti/launch`, { redirect: 'manual' });
    assert.equal(r.status, 400); assert.match(await r.text(), /chưa được khai/);
  });
  await t('client_id sai → từ chối', async () => { const r = await login({ client_id: 'khac' }); assert.equal(r.status, 400); });
  await t('target_link_uri trỏ sang trang khác → từ chối (chống chuyển hướng mở)', async () => {
    const r = await login({ target_link_uri: 'https://evil.example/x' }); assert.equal(r.status, 400);
  });
  await t('Chèn mã qua lti_storage_target bị chặn (không XSS)', async () => {
    const r = await login({ lti_storage_target: '</script><script>alert(1)</script>' });
    const h = await r.text();
    assert.ok(!h.includes('<script>alert'), 'mã độc lọt vào trang');
  });
  await t('Chữ kí của khóa lạ → 401', async () => {
    const r = await launch('gv-chau', {}, { tok: (n) => idToken({ sub: 'gv-chau', ...teacherClaims() }, n, { key: evilPriv }) }); assert.equal(r.status, 401);
  });
  await t('Sai nonce → 401', async () => {
    const r = await launch('gv-chau', {}, { tok: () => idToken({ sub: 'gv-chau', ...teacherClaims() }, 'sai') }); assert.equal(r.status, 401);
  });
  await t('Sai aud (token cho app khác) → 401', async () => {
    const r = await launch('gv-chau', {}, { tok: (n) => idToken({ sub: 'gv-chau', ...teacherClaims() }, n, { aud: 'app-khac' }) }); assert.ok([400, 401].includes(r.status), String(r.status));
  });
  await t('id_token hết hạn → 401', async () => {
    const r = await launch('gv-chau', {}, { tok: (n) => idToken({ sub: 'gv-chau', ...teacherClaims() }, n, { exp: Math.floor(Date.now() / 1000) - 120 }) });
    assert.equal(r.status, 401);
  });
  await t('deployment_id chưa khai → 401', async () => {
    const r = await launch('gv-chau', { ...teacherClaims(), [C + 'deployment_id']: '99' }); assert.equal(r.status, 401);
  });
  await t('LTI 1.1 / phiên bản lạ → 400', async () => {
    const r = await launch('gv-chau', { ...teacherClaims(), [C + 'version']: '1.1' }); assert.equal(r.status, 400);
  });
  await t('message_type lạ → 400', async () => {
    const r = await launch('gv-chau', { ...teacherClaims(), [C + 'message_type']: 'LtiSubmissionReviewRequest' }); assert.equal(r.status, 400);
  });
  await t('Dùng lại state đã dùng → 400', async () => {
    const r = await launch('gv-chau', teacherClaims());
    const again = await fetch(`${APP}/lti/launch`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ id_token: r.tok, state: r.state }) });
    assert.equal(again.status, 400);
  });
  await t('State quá 10 phút → 400', async () => {
    const r1 = await login(); const a = new URL(r1.headers.get('location')!);
    await db`update lti_states set created_at = now() - interval '11 minutes' where state = ${a.searchParams.get('state')}`;
    const tok = await idToken({ sub: 'gv-chau', ...teacherClaims() }, a.searchParams.get('nonce')!);
    const r2 = await fetch(`${APP}/lti/launch`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ id_token: tok, state: a.searchParams.get('state')! }) });
    assert.equal(r2.status, 400);
  });
  await t('Safari/iPad: xác nhận qua kho nền tảng đúng → vào được', async () => {
    const r = await launch('gv-chau', teacherClaims(), { storage: true }); assert.equal(r.status, 302);
  });
  await t('Safari/iPad: giá trị kho sai → 403, vé dùng lại → 400', async () => {
    const r = await launch('gv-chau', teacherClaims(), { storage: true, finishValue: () => 'gia' }); assert.equal(r.status, 403);
    const again = await fetch(`${APP}/lti/finish`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ticket: r.ticket!, value: r.nonce }) });
    assert.equal(again.status, 400);
  });
  await t('Phụ huynh (Mentor) → trang thông báo, không vào app', async () => {
    const r = await launch('ph-1', { ...teacherClaims(), [C + 'roles']: [ROLE + 'Mentor'] }); assert.match(noticeOf(r.loc), /Phụ huynh/);
  });
  await t('HS của lớp mà GV chưa mở app → hướng dẫn chờ', async () => {
    const r = await launch('hs-x', { name: 'X', [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Learner'], [C + 'context']: ctxB });
    assert.match(noticeOf(r.loc), /mở GócHọc AI từ lớp này/);
  });
  await t('HS mở khi lớp chưa có phiên nào đang mở → thông báo', async () => {
    const r = await launch('hs-an', { name: 'An', [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Learner'], [C + 'context']: ctx });
    assert.match(noticeOf(r.loc), /chưa có phiên/);
  });
  await t('JWKS công khai đúng định dạng', async () => {
    const j = await api('/lti/jwks'); assert.equal(j.keys[0].alg, 'RS256'); assert.ok(j.keys[0].kid && j.keys[0].n && !j.keys[0].d, 'không được lộ khóa bí mật');
  });

  // ═══════════════════ 2. Soạn phiên + Deep Linking ═══════════════════
  G('2. Soạn phiên, Deep Linking');
  await t('Tạo phiên, lưu 3 góc với 4 kiểu nhiệm vụ', async () => {
    const s = await api('/api/teacher/sessions', { t: T, body: { title: 'Văn tả người', subject: 'Tiếng Việt', class_id: classId } });
    sesId = s.id;
    const full = await api(`/api/teacher/sessions/${sesId}`, { t: T });
    const st = full.stations.slice(0, 3);
    st[0].tasks = [
      { title: 'TN', type: 'quiz', points: 10, scoring_mode: 'individual', skills: ['TV5.MOBAI'], content: { questions: [
        { q: 'Câu 1', options: ['a', 'b', 'c'], answer: 1 }, { q: 'Câu 2', options: ['a', 'b'], answer: 0 }] } },
      { title: 'TH', type: 'practice', points: 6, scoring_mode: 'group_equal', content: { steps: ['1', '2', '3'] } }];
    st[1].tasks = [{ title: 'TL', type: 'short_answer', points: 10, scoring_mode: 'group_leader_tag', content: { prompt: 'Viết' } }];
    st[2].tasks = [{ title: 'Ảnh', type: 'photo', points: 4, scoring_mode: 'group_equal', content: { prompt: 'Chụp' } }];
    const r = await api(`/api/teacher/sessions/${sesId}`, { t: T, method: 'PUT', body: { ...full.session, class_id: classId, device_mode: 'shared', stations: st } });
    assert.equal(r.ok, true, JSON.stringify(r));
  });
  await t('Đầu vào xấu bị làm sạch (đáp án ngoài khoảng, mã kĩ năng có dấu cách/kí tự lạ, id giả)', async () => {
    const full = await api(`/api/teacher/sessions/${sesId}`, { t: T });
    const st = full.stations.map((s: any) => ({ ...s }));
    st[0].tasks = [...st[0].tasks, { id: 'khong-phai-uuid', title: 'X', type: 'quiz', points: 999, skills: 'A B <script>', content: { questions: [{ q: 'q', options: ['1', '2'], answer: 9 }, { q: '', options: ['1'] }] } }];
    const r = await api(`/api/teacher/sessions/${sesId}`, { t: T, method: 'PUT', body: { ...full.session, class_id: classId, stations: st } });
    assert.equal(r.ok, true, JSON.stringify(r));
    const after = await api(`/api/teacher/sessions/${sesId}`, { t: T });
    const x = after.stations[0].tasks[2];
    assert.equal(x.points, 100); assert.equal(x.content.questions.length, 1); assert.equal(x.content.questions[0].answer, 1);
    assert.deepEqual(x.skills, ['A', 'B']);
    // xoá lại nhiệm vụ thử
    after.stations[0].tasks = after.stations[0].tasks.slice(0, 2);
    await api(`/api/teacher/sessions/${sesId}`, { t: T, method: 'PUT', body: { ...after.session, class_id: classId, stations: after.stations } });
  });
  await t('Soạn bài: lưu nhiều lần không tạo trùng, bỏ lựa chọn trống vẫn đúng đáp án, trang chính đếm đúng', async () => {
    const s = await api('/api/teacher/sessions', { t: T, body: { title: 'Lưu nhiều lần', class_id: classId } });
    const goc = [{ name: 'A', emoji: '📖', tasks: [{ title: 'Q', type: 'quiz', points: 10, content: { questions: [{ q: 'q', options: ['', 'sai', 'đúng'], answer: 2 }, { q: 'q2', options: ['x', '', 'y', 'z'], answer: 0 }, { q: '   ', options: ['1', '2'] }] } }, { title: 'P', type: 'practice', points: 5, content: { steps: ['a', '  ', 'b'] } }] }, { name: 'B', emoji: '✋', tasks: [] }] as any[];
    const luu = () => api(`/api/teacher/sessions/${s.id}`, { t: T, method: 'PUT', body: { title: 'Lưu nhiều lần', class_id: classId, stations: goc } });
    const r = await luu(); assert.deepEqual(r.stations.map((x: any) => x.tasks.length), [2, 0]);
    goc.forEach((g, i) => { g.id = r.stations[i].id; g.tasks.forEach((v: any, j: number) => { v.id = r.stations[i].tasks[j]; }); });
    assert.deepEqual((await luu()).stations, r.stations, 'lưu lại phải giữ nguyên mã');
    const f = await api(`/api/teacher/sessions/${s.id}`, { t: T }), qs = f.stations[0].tasks[0].content.questions;
    assert.equal(f.stations.length, 2); assert.equal(f.stations[0].tasks.length, 2); assert.equal(qs.length, 2);
    assert.equal(qs[0].options[qs[0].answer], 'đúng'); assert.equal(qs[1].options[qs[1].answer], 'x'); assert.deepEqual(f.stations[0].tasks[1].content.steps, ['a', 'b']);
    const me = (await api('/api/teacher/me', { t: T })).sessions.find((x: any) => x.id === s.id); assert.equal(me.tasks, 2); assert.equal(me.stations, 2); assert.equal(me.pending, 0);
    await api(`/api/teacher/sessions/${s.id}`, { t: T, method: 'DELETE' });
  });
  await t('Ít hơn 2 góc → 400', async () => {
    const full = await api(`/api/teacher/sessions/${sesId}`, { t: T });
    const r = await api(`/api/teacher/sessions/${sesId}`, { t: T, method: 'PUT', body: { ...full.session, stations: [full.stations[0]] } }); assert.equal(r.status, 400);
  });
  let dlTicket = '', dlTok = '';
  const dlClaims = (multi: boolean) => ({ ...teacherClaims(), [C + 'message_type']: 'LtiDeepLinkingRequest',
    'https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings': { deep_link_return_url: `${PLATFORM}/dl`, accept_types: ['ltiResourceLink'], accept_multiple: multi, data: 'D' } });
  await t('Deep Linking: content item kí đúng, lineItem = tổng điểm (30)', async () => {
    const r = await launch('gv-chau', dlClaims(true));
    const m = /#\/lti\/([^/]+)\/chon-bai\/(.+)$/.exec(r.loc)!; dlTok = m[1]; dlTicket = m[2];
    const d = await api('/api/teacher/deeplink', { t: dlTok, body: { ticket: dlTicket, session_ids: [sesId] } });
    const { payload } = await jwtVerify(d.jwt, toolJwks, { issuer: CLIENT_ID, audience: PLATFORM });
    const it = (payload['https://purl.imsglobal.org/spec/lti-dl/claim/content_items'] as any[])[0];
    assert.equal(it.lineItem.scoreMaximum, 30); assert.equal(it.custom.phien, sesId);
    assert.equal(payload['https://purl.imsglobal.org/spec/lti-dl/claim/data'], 'D');
  });
  await t('Deep Linking: dùng lại vé → 400', async () => {
    const d = await api('/api/teacher/deeplink', { t: dlTok, body: { ticket: dlTicket, session_ids: [sesId] } }); assert.equal(d.status, 400);
  });
  await t('Deep Linking: nền tảng chỉ nhận 1 bài mà chọn 2 → 400', async () => {
    const s2 = await api('/api/teacher/sessions', { t: T, body: { title: 'Phiên 2', class_id: classId } });
    const r = await launch('gv-chau', dlClaims(false));
    const m = /#\/lti\/([^/]+)\/chon-bai\/(.+)$/.exec(r.loc)!;
    const d = await api('/api/teacher/deeplink', { t: m[1], body: { ticket: m[2], session_ids: [sesId, s2.id] } }); assert.equal(d.status, 400);
    await api(`/api/teacher/sessions/${s2.id}`, { t: T, method: 'DELETE' });
  });

  // ═══════════════════ 3. Quyền truy cập ═══════════════════
  G('3. Quyền truy cập, bảo mật');
  await t('GV thứ hai đăng kí bằng mã mời', async () => {
    const r = await api('/api/auth/register', { body: { email: `b${Date.now()}@th.vn`, password: 'matkhau123', full_name: 'Thầy B', invite_code: 'MOI' } }); T2 = r.token; assert.ok(T2);
  });
  await t('Không đăng nhập → 401', async () => { assert.equal((await api('/api/teacher/me')).status, 401); });
  await t('Mã giả (kí bằng khóa khác / alg none) → 401', async () => {
    const forged = await new SignJWT({ k: 't', sub: randomUUID() }).setProtectedHeader({ alg: 'HS256' }).setAudience('gochoc-app').setExpirationTime('1h').sign(new TextEncoder().encode('sai-khoa'));
    assert.equal((await api('/api/teacher/me', { t: forged })).status, 401);
    const none = Buffer.from('{"alg":"none"}').toString('base64url') + '.' + Buffer.from(JSON.stringify({ k: 't', sub: randomUUID(), aud: 'gochoc-app' })).toString('base64url') + '.';
    assert.equal((await api('/api/teacher/me', { t: none })).status, 401);
  });
  await t('GV khác: không xem/sửa/xoá phiên, lớp, HS, bài nộp, nhóm', async () => {
    assert.equal((await api(`/api/teacher/sessions/${sesId}`, { t: T2 })).status, 403);
    assert.equal((await api(`/api/teacher/sessions/${sesId}/live`, { t: T2 })).status, 403);
    assert.equal((await api(`/api/teacher/sessions/${sesId}/report`, { t: T2 })).status, 403);
    assert.equal((await api(`/api/teacher/sessions/${sesId}/report/details`, { t: T2 })).status, 403);
    assert.equal((await api(`/api/teacher/sessions/${sesId}`, { t: T2, method: 'DELETE' })).status, 403);
    assert.equal((await api(`/api/teacher/classes/${classId}`, { t: T2 })).status, 404);
    assert.equal((await api(`/api/teacher/classes/${classId}/students`, { t: T2, body: { text: 'Kẻ lạ' } })).status, 404);
  });
  await t('Mã không đúng dạng UUID → 400/404, không phải lỗi máy chủ 500', async () => {
    for (const p of ['/api/teacher/sessions/abc', '/api/teacher/classes/abc', '/api/teacher/sessions/abc/live']) {
      const r = await api(p, { t: T }); assert.ok([400, 403, 404].includes(r.status), `${p} → ${r.status}`);
    }
  });
  await t('Đăng nhập sai 8 lần → khoá 15 phút (đúng mật khẩu cũng chờ)', async () => {
    const email = `c${Date.now()}@th.vn`;
    await api('/api/auth/register', { body: { email, password: 'matkhau123', full_name: 'Cô C', invite_code: 'MOI' } });
    for (let i = 0; i < 8; i++) assert.equal((await api('/api/auth/login', { body: { email, password: 'sai' }, ip: '10.9.9.9' })).status, 401);
    assert.equal((await api('/api/auth/login', { body: { email, password: 'matkhau123' }, ip: '10.9.9.9' })).status, 429);
  });
  await t('Mã mời sai → 403', async () => {
    assert.equal((await api('/api/auth/register', { body: { email: 'z@z.vn', password: 'matkhau123', full_name: 'Z', invite_code: 'sai' } })).status, 403);
  });

  await t('Dán danh sách nhiều kiểu (Excel/VnEdu có cột STT, có dòng tiêu đề, dấu phẩy, đánh số)', async () => {
    const c = await api('/api/teacher/classes', { t: T, body: { name: 'Lớp dán' } });
    const text = 'STT\tHọ và tên\tGiới tính\n1\tNguyễn Minh An\tNam\n2\tTrần Thu Bình\tNữ\nLê Cường, nam\n4. Phạm Dung\n5\tHS0123\tVõ Em\tNam';
    const r = await api(`/api/teacher/classes/${c.id}/students`, { t: T, body: { text } }); assert.equal(r.added, 5, JSON.stringify(r));
    const cl = await api(`/api/teacher/classes/${c.id}`, { t: T });
    const by = Object.fromEntries(cl.students.map((x: any) => [x.display_name, x.gender]));
    assert.deepEqual(by, { 'Nguyễn Minh An': 'male', 'Trần Thu Bình': 'female', 'Lê Cường': 'male', 'Phạm Dung': 'other', 'Võ Em': 'male' });
  });

  // ═══════════════════ 4. Phòng chờ, HS vào ═══════════════════
  G('4. Phòng chờ, chia nhóm, HS vào lớp');
  const kidsList = [['hs-an', 'Nguyễn An', 'male'], ['hs-binh', 'Trần Bình', 'female'], ['hs-cuong', 'Lê Cường', 'male'], ['hs-dung', 'Phạm Dung', 'female'], ['hs-em', 'Võ Em', 'male'], ['hs-hoa', 'Lý Hoa', 'female']];
  await t('Mở phòng chờ; 6 HS mở bài từ nền tảng (1 em qua kho Safari)', async () => {
    const o = await api(`/api/teacher/sessions/${sesId}/open`, { t: T, body: {} }); assert.equal(o.ok, true);
    for (const [sub, name, gender] of kidsList) {
      const r = await launch(sub, { name, [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Learner'], [C + 'context']: ctx, [C + 'custom']: { phien: sesId, gender }, ...ags('li-1') }, { storage: sub === 'hs-dung' });
      assert.equal(r.status, 302, sub); kids[sub] = tokenOf(r.loc);
    }
    const live = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    assert.equal(live.roster.length, 6);
    for (const [sub, name] of kidsList) kidIds[sub] = live.roster.find((x: any) => x.display_name === name).id;
  });
  await t('HS gõ mã phiên ở trạng thái phòng chờ mà chưa có nhóm → danh sách nhóm rỗng', async () => {
    const live = await api(`/api/teacher/sessions/${sesId}/live`, { t: T }); joinCode = live.session.join_code; obsCode = live.session.observer_code;
    const j = await api('/api/join', { body: { code: joinCode } }); assert.equal(j.groups.length, 0);
  });
  await t('Chia 3 nhóm cân bằng nam/nữ (vắng 0) → mỗi nhóm 1 nam 1 nữ, có NT', async () => {
    await api(`/api/teacher/sessions/${sesId}/groups`, { t: T, body: { mode: 'gender_balanced', count: 3 } });
    const live = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    assert.equal(live.groups.length, 3);
    for (const g of live.groups) {
      assert.equal(g.members.length, 2);
      assert.equal(g.members.filter((m: any) => m.gender === 'male').length, 1, 'lệch giới');
      assert.equal(g.members.filter((m: any) => m.role === 'leader').length, 1);
    }
    // xuất phát ở các góc khác nhau
    assert.equal(new Set(live.groups.map((g: any) => g.start_offset)).size, 3);
  });
  await t('Điểm danh vắng: chia lại bỏ 1 em → 5 em', async () => {
    await api(`/api/teacher/sessions/${sesId}/groups`, { t: T, body: { mode: 'random', count: 2, absent: [kidIds['hs-hoa']] } });
    const live = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    assert.equal(live.groups.reduce((a: number, g: any) => a + g.members.length, 0), 5);
  });
  await t('HS vào muộn (mở lại từ nền tảng) tự vào nhóm ít người nhất', async () => {
    const r = await launch('hs-hoa', { name: 'Lý Hoa', [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Learner'], [C + 'context']: ctx, [C + 'custom']: { phien: sesId, gender: 'female' }, ...ags('li-1') });
    kids['hs-hoa'] = tokenOf(r.loc);
    const live = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    assert.deepEqual(live.groups.map((g: any) => g.members.length).sort(), [3, 3]);
  });
  await t('Chia lại bằng tay: chuyển bạn, đặt NT + thư kí, 1 bạn không trùng 2 nhóm', async () => {
    const live = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    const [g1, g2] = live.groups;
    const move = g2.members[0];
    const groups = [
      { id: g1.id, name: g1.name, members: [...g1.members.map((m: any, i: number) => ({ student_id: m.id, role: i === 0 ? 'leader' : i === 1 ? 'secretary' : 'member' })), { student_id: move.id, role: 'member' }] },
      { id: g2.id, name: g2.name, members: g2.members.map((m: any, i: number) => ({ student_id: m.id, role: i === 1 ? 'leader' : 'member' })) },
    ];
    await api(`/api/teacher/sessions/${sesId}/groups`, { t: T, method: 'PUT', body: { groups } });
    const after = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    assert.deepEqual(after.groups.map((g: any) => g.members.length), [g1.members.length + 1, g2.members.length - 1], JSON.stringify(after.groups.map((g: any) => g.members.length)));
    const all = after.groups.flatMap((g: any) => g.members.map((m: any) => m.id));
    assert.equal(new Set(all).size, all.length);
  });
  await t('Nộp bài khi chưa bắt đầu → 400', async () => {
    const st = await api('/api/me/state', { t: kids['hs-an'] }); assert.equal(st.station, null);
    const full = await api(`/api/teacher/sessions/${sesId}`, { t: T });
    const r = await api('/api/me/submit', { t: kids['hs-an'], body: { task_id: full.stations[0].tasks[0].id, answer: { choices: [1, 0] } } });
    assert.equal(r.status, 400);
  });
  await t('Bắt đầu phiên', async () => { assert.equal((await api(`/api/teacher/sessions/${sesId}/start`, { t: T, body: {} })).ok, true); });
  await t('Đang học không cho "chia lại cả lớp" (tránh mất máy nhóm, chat)', async () => {
    assert.equal((await api(`/api/teacher/sessions/${sesId}/groups`, { t: T, body: { mode: 'random', count: 2 } })).status, 400);
  });

  // ═══════════════════ 5. Máy dùng chung + 3 cách chấm ═══════════════════
  G('5. Máy dùng chung, 3 cách chấm, chấm lại, XP');
  const live0 = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
  const g1 = live0.groups[0];                    // 4 bạn: NT, thư kí, 2 thành viên
  const leader = g1.members.find((m: any) => m.role === 'leader');
  const secretary = g1.members.find((m: any) => m.role === 'secretary');
  const plain = g1.members.filter((m: any) => m.role === 'member');
  let GT = '';
  await t('Máy chung vào bằng mã 4 số; sai mã 4 số → 404', async () => {
    assert.equal((await api('/api/join', { body: { code: '0000' === joinCode ? '0001' : '0000' } })).status, 404);
    const j = await api('/api/join', { body: { code: joinCode } });
    const e = await api('/api/join/enter', { body: { code: joinCode, group_id: j.groups.find((x: any) => x.id === g1.id).id } }); GT = e.token; assert.ok(GT);
  });
  const st0 = await api('/api/me/state', { t: GT });
  const stationIdx0 = st0.station?.index;
  const tasksByType = async () => {
    const full = await api(`/api/teacher/sessions/${sesId}`, { t: T });
    const all = full.stations.flatMap((s: any) => s.tasks.map((x: any) => ({ ...x, station_id: s.id })));
    return { quiz: all.find((x: any) => x.type === 'quiz'), prac: all.find((x: any) => x.type === 'practice'), sa: all.find((x: any) => x.type === 'short_answer'), photo: all.find((x: any) => x.type === 'photo') };
  };
  const TK = await tasksByType();
  await t('Máy chung chưa chọn người → bài cá nhân bị chặn', async () => {
    const r = await api('/api/me/submit', { t: GT, body: { task_id: TK.quiz.id, answer: { choices: [1, 0] } } }); assert.equal(r.status, 400);
  });
  await t('Đáp án không gửi xuống máy HS (kể cả gợi ý, bài mẫu)', async () => {
    const s = await api('/api/me/state', { t: GT });
    const raw = JSON.stringify(s);
    assert.ok(!raw.includes('"answer"') && !raw.includes('"rubric"') && !raw.includes('"sample"'));
  });
  await t('Cá nhân: bạn 1 đúng 1/2 (5đ), bạn 2 đúng 2/2 (10đ); làm lại kém hơn không bị trừ', async () => {
    GT = (await api('/api/me/switch', { t: GT, body: { student_id: plain[0].id } })).token;
    let r = await api('/api/me/submit', { t: GT, body: { task_id: TK.quiz.id, answer: { choices: [1, 1] }, client_id: 'q1' } }); assert.equal(r.score, 5, JSON.stringify(r));
    r = await api('/api/me/submit', { t: GT, body: { task_id: TK.quiz.id, answer: { choices: [0, 1] }, client_id: 'q2' } }); assert.equal(r.score, 0);
    GT = (await api('/api/me/switch', { t: GT, body: { student_id: plain[1].id } })).token;
    r = await api('/api/me/submit', { t: GT, body: { task_id: TK.quiz.id, answer: { choices: [1, 0] }, client_id: 'q3' } }); assert.equal(r.score, 10);
    const rep = await api(`/api/teacher/sessions/${sesId}/report`, { t: T });
    assert.equal(rep.students.find((s: any) => s.id === plain[0].id).scores[TK.quiz.id].score, 5);
  });
  await t('Gửi trùng (cùng client_id, mạng chập chờn) không ghi 2 lần', async () => {
    const r = await api('/api/me/submit', { t: GT, body: { task_id: TK.quiz.id, answer: { choices: [1, 0] }, client_id: 'q3' } }); assert.equal(r.duplicate, true);
  });
  await t('Chuyển sang bạn ngoài nhóm → 400', async () => {
    assert.equal((await api('/api/me/switch', { t: GT, body: { student_id: live0.groups[1].members[0].id } })).status, 400);
  });
  await t('Cả nhóm cùng điểm: 2/3 bước → mọi bạn 4đ', async () => {
    const r = await api('/api/me/submit', { t: GT, body: { task_id: TK.prac.id, answer: { checked: [true, true, false] } } }); assert.equal(r.score, 4);
    const rep = await api(`/api/teacher/sessions/${sesId}/report`, { t: T });
    for (const m of g1.members) assert.equal(rep.students.find((s: any) => s.id === m.id).scores[TK.prac.id].score, 4);
  });
  await t('NT gắn tên: thành viên thường nộp → 403; thư kí nộp được; gắn bạn nhóm khác bị bỏ qua', async () => {
    GT = (await api('/api/me/switch', { t: GT, body: { student_id: plain[0].id } })).token;
    assert.equal((await api('/api/me/submit', { t: GT, body: { task_id: TK.sa.id, answer: { text: 'Bài' }, tagged_ids: [plain[0].id] } })).status, 403);
    GT = (await api('/api/me/switch', { t: GT, body: { student_id: secretary.id } })).token;
    const r = await api('/api/me/submit', { t: GT, body: { task_id: TK.sa.id, answer: { text: 'Mẹ em hiền.' }, tagged_ids: [leader.id, secretary.id, live0.groups[1].members[0].id] } });
    assert.equal(r.status, 'pending');
    const subs = await api(`/api/teacher/sessions/${sesId}/submissions?status=pending`, { t: T });
    assert.equal(subs.submissions[0].submitted_for.length, 2);
  });
  await t('Gắn tên mà không chọn ai → 400', async () => {
    assert.equal((await api('/api/me/submit', { t: GT, body: { task_id: TK.sa.id, answer: { text: 'x' }, tagged_ids: [] } })).status, 400);
  });
  await t('Ảnh không hợp lệ → 400; ảnh hợp lệ → chờ chấm', async () => {
    assert.equal((await api('/api/me/submit', { t: GT, body: { task_id: TK.photo.id, answer: { image: 'javascript:alert(1)' } } })).status, 400);
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const r = await api('/api/me/submit', { t: GT, body: { task_id: TK.photo.id, answer: { image: png } } }); assert.equal(r.status, 'pending');
    // Danh sách chấm bài không kèm ảnh (cả lớp nộp ảnh sẽ vượt 4,5 MB mỗi lượt), ảnh lấy riêng từng bài
    const ds = await api(`/api/teacher/sessions/${sesId}/submissions?status=pending`, { t: T }), ph = ds.submissions.find((x: any) => x.type === 'photo');
    assert.equal(ph.has_image, true); assert.ok(!JSON.stringify(ds).includes('base64')); assert.equal((await api(`/api/teacher/submissions/${ph.id}/image`, { t: T })).image, png);
    assert.equal(ds.submissions.find((x: any) => x.type === 'short_answer').has_image, false);
  });
  await t('GV chấm tự luận 8đ → vào điểm 2 bạn; chấm lại 6đ → điểm giảm, XP tính lại đúng', async () => {
    const subs = await api(`/api/teacher/sessions/${sesId}/submissions?status=pending`, { t: T });
    const sa = subs.submissions.find((x: any) => x.type === 'short_answer');
    await api(`/api/teacher/submissions/${sa.id}/grade`, { t: T, body: { score: 8, feedback: 'Tốt' } });
    await api(`/api/teacher/submissions/${sa.id}/grade`, { t: T, body: { score: 6 } });
    const rep = await api(`/api/teacher/sessions/${sesId}/report`, { t: T });
    const L = rep.students.find((s: any) => s.id === leader.id);
    assert.equal(L.scores[TK.sa.id].score, 6);
    const [{ total_xp }] = await db`select total_xp from students where id = ${leader.id}`;
    assert.equal(total_xp, Math.round(L.total), `XP ${total_xp} ≠ tổng điểm ${L.total}`);
  });
  await t('Chấm điểm vượt thang / chữ → bị giới hạn hoặc từ chối', async () => {
    const subs = await api(`/api/teacher/sessions/${sesId}/submissions?status=pending`, { t: T });
    const ph = subs.submissions.find((x: any) => x.type === 'photo');
    assert.equal((await api(`/api/teacher/submissions/${ph.id}/grade`, { t: T, body: { score: 'abc' } })).status, 400);
    await api(`/api/teacher/submissions/${ph.id}/grade`, { t: T, body: { score: 99 } });
    const [row] = await db`select score from submissions where id = ${ph.id}`; assert.equal(Number(row.score), 4);
  });
  await t('GV khác không chấm được bài của phiên này', async () => {
    const subs = await api(`/api/teacher/sessions/${sesId}/submissions`, { t: T });
    assert.equal((await api(`/api/teacher/submissions/${subs.submissions[0].id}/grade`, { t: T2, body: { score: 0 } })).status, 403);
  });
  await t('Nộp nhiệm vụ của phiên khác → 404', async () => {
    const other = await api('/api/teacher/sessions', { t: T2, body: { title: 'Phiên lạ' } });
    const full = await api(`/api/teacher/sessions/${other.id}`, { t: T2 });
    full.stations[0].tasks = [{ title: 'q', type: 'quiz', points: 5, content: { questions: [{ q: 'q', options: ['1', '2'], answer: 0 }] } }];
    await api(`/api/teacher/sessions/${other.id}`, { t: T2, method: 'PUT', body: { ...full.session, stations: full.stations } });
    const f2 = await api(`/api/teacher/sessions/${other.id}`, { t: T2 });
    assert.equal((await api('/api/me/submit', { t: GT, body: { task_id: f2.stations[0].tasks[0].id, answer: { choices: [0] } } })).status, 404);
  });

  // ═══════════════════ 6. Luân chuyển ═══════════════════
  G('6. Luân chuyển góc');
  await t('GV chuyển cả lớp: mọi nhóm sang góc kế tiếp', async () => {
    const before = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    await api(`/api/teacher/sessions/${sesId}/next-round`, { t: T, body: {} });
    const after = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    const ids = after.stations.map((s: any) => s.id);
    for (const g of after.groups) {
      const b = before.groups.find((x: any) => x.id === g.id);
      assert.equal(ids.indexOf(g.station_id), (ids.indexOf(b.station_id) + 1) % ids.length);
    }
  });
  await t('Lùi 1 nhóm quá vòng đầu không làm hỏng (ở góc xuất phát, không “mất góc”)', async () => {
    for (let i = 0; i < 5; i++) await api(`/api/teacher/sessions/${sesId}/next-round`, { t: T, body: { group_id: g1.id, back: true } });
    const s = await api('/api/me/state', { t: GT });
    assert.ok(s.station, 'nhóm bị mất góc'); assert.equal(s.station.index, stationIdx0);
    await db`update groups set extra_offset = 0 where id = ${g1.id}`;
  });
  await t('Tự chuyển theo giờ: lùi đồng hồ 25 phút (10 phút/góc) → +2 vòng', async () => {
    const full = await api(`/api/teacher/sessions/${sesId}`, { t: T });
    await api(`/api/teacher/sessions/${sesId}`, { t: T, method: 'PUT', body: { ...full.session, class_id: classId, rotation_mode: 'fixed', rotation_minutes: 10, stations: full.stations } });
    const b = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    await db`update sessions set round_started_at = now() - interval '25 minutes' where id = ${sesId}`;
    const a = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    assert.equal(a.session.round, b.session.round + 2);
    assert.ok(new Date(a.session.ends_at).getTime() - Date.now() > 4 * 60_000);
  });
  await t('Đi hết các góc → “đã đi hết”, không có nhiệm vụ', async () => {
    await db`update sessions set round_started_at = now() - interval '200 minutes' where id = ${sesId}`;
    const s = await api('/api/me/state', { t: GT }); assert.equal(s.finished_all, true); assert.equal(s.station, null);
    await db`update sessions set rotation_mode = 'teacher_directed', current_round = 0, round_started_at = now() where id = ${sesId}`;
  });

  // ═══════════════════ 7. Bot, tin nhắn, giới hạn ═══════════════════
  G('7. Bot, tin nhắn, giới hạn');
  await t('Bot (không có khóa AI) trả lời gợi ý; quá 8 tin/phút → 429', async () => {
    GT = (await api('/api/me/switch', { t: GT, body: { student_id: leader.id } })).token;
    const s = await api('/api/me/state', { t: GT });
    const first = await api('/api/me/chat', { t: GT, body: { station_id: s.station.id, message: 'chào bot' } });
    assert.equal(first.ai, false); assert.ok(first.text.length > 5);
    let last = 0;
    for (let i = 0; i < 9; i++) last = (await api('/api/me/chat', { t: GT, body: { station_id: s.station.id, message: 'hỏi ' + i } })).status;
    assert.equal(last, 429);
  });
  await t('Chat ở góc của phiên khác → 404', async () => {
    const other = live0.groups[1].members[0];
    const sub = Object.keys(kidIds).find((k) => kidIds[k] === other.id)!;
    const r = await api('/api/me/chat', { t: kids[sub], body: { station_id: randomUUID(), message: 'x' } }); assert.ok([404, 400].includes(r.status), JSON.stringify(r));
  });
  await t('Nhóm nhắn GV → cờ cần giúp; GV trả lời → cờ tắt, HS thấy tin', async () => {
    await api('/api/me/message', { t: GT, body: { content: 'Cần giúp' } });
    let live = await api(`/api/teacher/sessions/${sesId}/live`, { t: T }); assert.equal(live.groups.find((g: any) => g.id === g1.id).help, true);
    await api(`/api/teacher/sessions/${sesId}/message`, { t: T, body: { group_id: g1.id, content: 'Cô tới đây' } });
    live = await api(`/api/teacher/sessions/${sesId}/live`, { t: T }); assert.equal(live.groups.find((g: any) => g.id === g1.id).help, false);
    const s = await api('/api/me/state', { t: GT }); assert.ok(s.messages.some((m: any) => m.from_teacher && m.content === 'Cô tới đây'));
  });
  await t('Tin nhắn GV gửi vào nhóm của phiên KHÁC → bị chặn', async () => {
    const r = await api(`/api/teacher/sessions/${sesId}/message`, { t: T, body: { group_id: randomUUID(), content: 'x' } }); assert.equal(r.status, 404);
  });
  await t('Nhóm khác không thấy tin nhắn riêng của nhóm này', async () => {
    const other = live0.groups[1].members[0];
    const sub = Object.keys(kidIds).find((k) => kidIds[k] === other.id)!;
    const s = await api('/api/me/state', { t: kids[sub] }); assert.ok(!s.messages.some((m: any) => m.content === 'Cô tới đây'));
  });
  await t('Dò mã phiên: 40 lần sai từ 1 địa chỉ → bị chặn; địa chỉ khác vẫn vào được', async () => {
    let st = 0;
    for (let i = 0; i < 41; i++) { const c = String(1000 + i); if (c === joinCode) continue; st = (await api('/api/join', { body: { code: c }, ip: '10.6.6.6' })).status; }
    assert.equal(st, 429);
    assert.equal((await api('/api/join', { body: { code: joinCode }, ip: '10.6.6.6' })).status, 429);
    assert.ok((await api('/api/join', { body: { code: joinCode }, ip: '10.7.7.7' })).session);
  });
  await t('Cả trường chung 1 wifi: 80 lần vào đúng mã không bị chặn', async () => {
    for (let i = 0; i < 80; i++) assert.ok((await api('/api/join', { body: { code: joinCode }, ip: '10.8.8.8' })).session);
  });
  await t('GV dự giờ: vào bằng mã 6 số, chỉ xem, không thấy tin nhắn, không gọi được API GV', async () => {
    const o = await api('/api/observe', { body: { code: obsCode } });
    const l = await api('/api/observe/live', { t: o.token }); assert.equal(l.messages.length, 0); assert.equal(l.session.observer_code, undefined);
    assert.equal((await api(`/api/teacher/sessions/${sesId}/live`, { t: o.token })).status, 401);
    assert.equal((await api('/api/me/state', { t: o.token })).status, 401);
  });
  await t('GV đặt lại máy nhóm → mã máy cũ hết hiệu lực', async () => {
    await api(`/api/teacher/groups/${g1.id}/reset-device`, { t: T, body: {} });
    assert.equal((await api('/api/me/state', { t: GT })).status, 401);
    const e = await api('/api/join/enter', { body: { code: joinCode, group_id: g1.id, student_id: leader.id } }); GT = e.token;
    assert.equal((await api('/api/me/state', { t: GT })).group.active_student_id, leader.id);
  });
  await t('Mã của HS không gọi được API GV', async () => {
    assert.equal((await api(`/api/teacher/sessions/${sesId}/live`, { t: kids['hs-an'] })).status, 401);
  });

  // ═══════════════════ 8. Gửi điểm về nền tảng ═══════════════════
  G('8. AGS + xAPI về nền tảng');
  await t('Nền tảng bảo trì (503) → điểm nằm chờ, ghi lỗi; nền tảng chạy lại → GV bấm gửi lại thành công', async () => {
    P.failAgs = true; const before = P.scores.length;
    await api('/api/me/submit', { t: GT, body: { task_id: (await api('/api/me/state', { t: GT })).tasks[0]?.id, answer: { checked: [true, true, true], choices: [1, 0] } } });
    const live = await api(`/api/teacher/sessions/${sesId}/live`, { t: T });
    assert.ok(live.lti.waiting > 0, 'không có mục chờ'); assert.match(String(live.lti.last_error), /503/);
    P.failAgs = false;
    const f = await api(`/api/teacher/sessions/${sesId}/lti/flush`, { t: T, body: {} });
    assert.equal(f.failed, 0); assert.ok(P.scores.length > before);
  });
  await t('Kết thúc phiên: điểm cuối Completed/FullyGraded khớp báo cáo cho cả 6 em', async () => {
    const end = await api(`/api/teacher/sessions/${sesId}/end`, { t: T, body: {} }); assert.equal(end.lti.failed, 0);
    const rep = await api(`/api/teacher/sessions/${sesId}/report`, { t: T });
    for (const [sub, name] of kidsList) {
      const last = P.scores.filter((s) => s.userId === sub).at(-1);
      assert.ok(last, 'thiếu ' + sub);
      assert.equal(last.activityProgress, 'Completed'); assert.equal(last.gradingProgress, 'FullyGraded'); assert.equal(last.scoreMaximum, 30);
      assert.equal(last.scoreGiven, rep.students.find((s: any) => s.display_name === name).total, name);
    }
  });
  await t('xAPI: mỗi câu trắc nghiệm có mã kĩ năng; mã câu không trùng; đúng người (sub)', async () => {
    const ans = P.xapi.filter((x) => x.verb.id.endsWith('answered'));
    assert.ok(ans.length >= 6);
    assert.ok(ans.every((x) => x.object.definition.extensions?.['https://open-edu.vn/xapi/skills']?.includes('TV5.MOBAI')));
    const ids = P.xapi.map((x) => x.id); assert.equal(new Set(ids).size, ids.length, 'trùng mã câu xAPI');
    assert.ok(P.xapi.every((x) => kidsList.some((k) => k[0] === x.actor.account.name)));
    assert.equal(P.tokens <= P.jtis.size, true);
  });
  await t('Sau khi kết thúc: nộp mới bị từ chối; bài offline (có client_id) trong 15 phút vẫn nhận', async () => {
    const s = await api('/api/me/state', { t: kids['hs-an'] });
    assert.equal(s.session.status, 'ended');
    const r1 = await api('/api/me/submit', { t: kids['hs-an'], body: { task_id: TK.quiz.id, answer: { choices: [1, 0] } } }); assert.equal(r1.status, 400);
    const r2 = await api('/api/me/submit', { t: kids['hs-an'], body: { task_id: TK.quiz.id, answer: { choices: [1, 0] }, client_id: 'offline-1' } }); assert.equal(r2.score, 10);
  });
  await t('HS mở lại bài sau khi kết thúc → về trang kết quả', async () => {
    const r = await launch('hs-an', { name: 'Nguyễn An', [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Learner'], [C + 'context']: ctx, [C + 'custom']: { phien: sesId }, ...ags('li-1') });
    assert.match(r.loc, /\/ket-qua$/);
  });
  await t('Hồ sơ HS: XP = tổng điểm, có huy hiệu', async () => {
    const p = await api('/api/me/profile', { t: kids['hs-an'] });
    assert.ok(p.badges.length >= 1); assert.equal(p.goals.length, 8); assert.ok(p.goals.every((x: any) => Number.isInteger(x.now) && x.need > 0)); assert.equal(p.student.total_xp, Math.round(Number(p.sessions[0].got)));
  });

  // ═══════════════════ 9. Đồng GV, nhân bản, mở lại ═══════════════════
  G('9. Đồng GV, nhân bản, mở lại phiên');
  await t('Thêm đồng GV theo email → xem được bảng điều khiển, không xoá được phiên', async () => {
    const me2 = await api('/api/teacher/me', { t: T2 });
    const email = (await db`select email from teachers where id = ${me2.me.id}`)[0].email;
    assert.equal((await api(`/api/teacher/sessions/${sesId}/collaborators`, { t: T, body: { email } })).ok, true);
    assert.ok((await api(`/api/teacher/sessions/${sesId}/live`, { t: T2 })).session);
    assert.equal((await api(`/api/teacher/sessions/${sesId}`, { t: T2, method: 'DELETE' })).status, 403);
  });
  await t('GV lớp KHÁC mở bài có custom phien của lớp này → KHÔNG tự thành đồng GV', async () => {
    const r = await launch('gv-khac', { ...teacherClaims(ctxB), name: 'Thầy D', [C + 'custom']: { phien: sesId } });
    const tk2 = tokenOf(r.loc);
    assert.equal((await api(`/api/teacher/sessions/${sesId}/live`, { t: tk2 })).status, 403);
  });
  await t('Nhân bản phiên: đủ góc + nhiệm vụ, mã phiên mới, trạng thái nháp', async () => {
    const d = await api(`/api/teacher/sessions/${sesId}/duplicate`, { t: T, body: {} });
    const f = await api(`/api/teacher/sessions/${d.id}`, { t: T });
    assert.equal(f.session.status, 'draft'); assert.equal(f.stations.length, 3);
    assert.equal(f.stations.reduce((a: number, s: any) => a + s.tasks.length, 0), 4);
  });
  await t('Mở lại phiên đã kết thúc → phòng chờ', async () => {
    await api(`/api/teacher/sessions/${sesId}/open`, { t: T, body: {} });
    assert.equal((await api(`/api/teacher/sessions/${sesId}/live`, { t: T })).session.status, 'lobby');
  });

  // ═══════════════════ 10. Tải đồng thời ═══════════════════
  G('10. Tải: 1 lớp 35 HS dùng cùng lúc');
  await t('35 HS máy riêng: 35 lần xem trạng thái + 35 lần nộp đồng thời không lỗi', async () => {
    const c = await api('/api/teacher/classes', { t: T, body: { name: 'Lớp tải' } });
    await api(`/api/teacher/classes/${c.id}/students`, { t: T, body: { text: Array.from({ length: 35 }, (_, i) => `HS ${i + 1}, ${i % 2 ? 'Nữ' : 'Nam'}`).join('\n') } });
    const s = await api('/api/teacher/sessions', { t: T, body: { title: 'Tải', class_id: c.id } });
    const f = await api(`/api/teacher/sessions/${s.id}`, { t: T });
    f.stations[0].tasks = [{ title: 'q', type: 'quiz', points: 10, content: { questions: [{ q: 'q', options: ['1', '2'], answer: 0 }] } }];
    for (const st of f.stations) st.tasks = [{ title: 'q', type: 'quiz', points: 10, content: { questions: [{ q: 'q', options: ['1', '2'], answer: 0 }] } }];
    await api(`/api/teacher/sessions/${s.id}`, { t: T, method: 'PUT', body: { ...f.session, class_id: c.id, device_mode: 'individual', stations: f.stations } });
    await api(`/api/teacher/sessions/${s.id}/groups`, { t: T, body: { mode: 'gender_balanced', count: 7 } });
    // Các nhóm chia cùng lúc có giờ tạo giống nhau: thứ tự vẫn phải đứng yên sau khi có nhóm bị cập nhật
    const thuTu = async () => (await api(`/api/teacher/sessions/${s.id}/live`, { t: T })).groups.map((g: any) => g.name).join();
    const truoc = await thuTu();
    for (const g of (await api(`/api/teacher/sessions/${s.id}/live`, { t: T })).groups.slice(0, 3)) { await api(`/api/teacher/groups/${g.id}/clear-help`, { t: T, body: {} }); assert.equal(await thuTu(), truoc, 'thứ tự nhóm bị đổi'); }
    await api(`/api/teacher/sessions/${s.id}/start`, { t: T, body: {} });
    const lv = await api(`/api/teacher/sessions/${s.id}/live`, { t: T });
    const toks = await Promise.all(lv.groups.flatMap((g: any) => g.members.map((m: any) => api('/api/join/enter', { body: { code: lv.session.join_code, student_id: m.id } }).then((r) => r.token))));
    assert.equal(toks.length, 35);
    const t0 = Date.now();
    const states = await Promise.all(toks.map((tk) => api('/api/me/state', { t: tk })));
    const t1 = Date.now();
    const subs = await Promise.all(toks.map((tk, i) => api('/api/me/submit', { t: tk, body: { task_id: states[i].tasks[0].id, answer: { choices: [0] }, client_id: 'load-' + i } })));
    const t2 = Date.now();
    assert.ok(subs.every((r) => r.score === 10), 'có bài lỗi');
    console.log(`     (35 trạng thái: ${t1 - t0} ms; 35 bài nộp: ${t2 - t1} ms — máy thử, CSDL cùng máy)`);
    const rep = await api(`/api/teacher/sessions/${s.id}/report`, { t: T });
    assert.equal(rep.students.filter((x: any) => x.total === 10).length, 35);
    assert.equal(rep.max, 40);
  });

  // ═══════════════════ 11. Dùng chung tài khoản OPEN-EDU ═══════════════════
  G('11. Dùng chung tài khoản OPEN-EDU');
  await t('Trang đăng nhập có nút "Đăng nhập bằng OPEN-EDU", tắt tự tạo tài khoản khi không có mã mời', async () => {
    const c = await api('/api/config'); assert.equal(c.openeduLoginUrl, 'https://openedu-hocopenlms.vercel.app/ung-dung/gochoc-ai'); assert.equal(c.selfRegister, true);
    process.env.TEACHER_INVITE_CODE = '';
    assert.equal((await api('/api/config')).selfRegister, false);
    assert.equal((await api('/api/auth/register', { body: { email: 'q@q.vn', password: 'matkhau123', full_name: 'Q', invite_code: '' } })).status, 403);
    process.env.TEACHER_INVITE_CODE = 'MOI';
  });
  if (process.env.TEST_ADMIN_URL) {
    const postgres = (await import('postgres')).default;
    const admin = postgres(process.env.TEST_ADMIN_URL, { prepare: false, max: 1 });
    const oeClass = 'oe-' + randomUUID().slice(0, 8);
    const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    await admin`insert into v2.profiles (id, role, name, class_id) values
      (${ids[0]}, 'student', 'Hà An', ${oeClass}), (${ids[1]}, 'student', 'Lý Bảo', ${oeClass}), (${ids[2]}, 'student', 'Mai Chi', ${oeClass}),
      (${ids[3]}, 'student', 'Đỗ Duy', 'lop-khac'), (${ids[4]}, 'teacher', 'Cô Tư', ${oeClass})`;
    const extra = randomUUID();
    await admin`insert into v2.profiles (id, role, name, class_id) values (${extra}, 'student', 'Vũ Giang', null)`;
    await admin`insert into v2.class_members (class_id, user_id, role) values (${oeClass}, ${extra}, 'student')`;
    let cls = '', tok = '';
    await t('GV mở GócHọc từ lớp OPEN-EDU → lớp có sẵn đủ 4 HS (đúng lớp, không lấy GV, không lấy lớp khác)', async () => {
      const r = await launch(ids[4], { name: 'Cô Tư', [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Instructor'], [C + 'context']: { id: oeClass, title: 'Lớp 5A9' } });
      tok = tokenOf(r.loc); cls = /\/lop\/([^/]+)/.exec(r.loc)![1];
      const c = await api(`/api/teacher/classes/${cls}`, { t: tok });
      assert.deepEqual(c.students.map((x: any) => x.display_name).sort(), ['Hà An', 'Lý Bảo', 'Mai Chi', 'Vũ Giang']);
      assert.ok(c.students.every((x: any) => x.from_lti));
    });
    await t('HS mở GócHọc bằng tài khoản OPEN-EDU → khớp đúng bạn đã có, không tạo trùng', async () => {
      const s = await api('/api/teacher/sessions', { t: tok, body: { title: 'Phiên OE', class_id: cls } });
      await api(`/api/teacher/sessions/${s.id}/open`, { t: tok, body: {} });
      const r = await launch(ids[0], { name: 'Hà An', [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Learner'], [C + 'context']: { id: oeClass } });
      assert.equal(r.status, 302);
      const c = await api(`/api/teacher/classes/${cls}`, { t: tok }); assert.equal(c.students.length, 4);
    });
    await t('Nhóm dùng chung máy: chia nhóm ngay từ danh sách OPEN-EDU (không cần từng em mở app trước)', async () => {
      const me = await api('/api/teacher/me', { t: tok });
      const s = me.sessions.find((x: any) => x.title === 'Phiên OE');
      const g = await api(`/api/teacher/sessions/${s.id}/groups`, { t: tok, body: { mode: 'random', count: 2 } });
      assert.equal(g.groups, 2);
      const j = await api('/api/join', { body: { code: s.join_code } });
      assert.equal(j.groups.reduce((a: number, x: any) => a + x.members.length, 0), 4);
    });
    await t('OPEN-EDU thêm HS mới / đổi tên → bấm "Lấy lại danh sách" cập nhật', async () => {
      const nid = randomUUID();
      await admin`insert into v2.profiles (id, role, name, class_id) values (${nid}, 'student', 'Phan Em', ${oeClass})`;
      await admin`update v2.profiles set name = 'Lý Gia Bảo' where id = ${ids[1]}`;
      const r = await api(`/api/teacher/classes/${cls}/sync`, { t: tok, body: {} });
      assert.equal(r.synced, true); assert.equal(r.total, 5); assert.equal(r.added, 1);
      const c = await api(`/api/teacher/classes/${cls}`, { t: tok });
      assert.ok(c.students.some((x: any) => x.display_name === 'Lý Gia Bảo'));
    });
    await t('Lớp tự tạo (không từ OPEN-EDU) → không đồng bộ, báo rõ lí do', async () => {
      const c = await api('/api/teacher/classes', { t: tok, body: { name: 'Lớp tay' } });
      const r = await api(`/api/teacher/classes/${c.id}/sync`, { t: tok, body: {} });
      assert.equal(r.synced, false);
    });
    await t('Tài khoản GócHọc vẫn KHÔNG đọc được bảng OPEN-EDU', async () => {
      await assert.rejects(db`select * from v2.profiles limit 1`);
    });
    await admin.end();
  }

  // ═══════════════════ 12. Hồi quy: sai điểm, mất bài, nhiều lớp, nhiều GV ═══════════════════
  G('12. Hồi quy: sai điểm, nhiều lớp, nhiều thầy/cô');
  {
    const L1 = { id: 'hq-' + randomUUID().slice(0, 8), title: 'Lớp HQ1' }, L2 = { id: 'hq-' + randomUUID().slice(0, 8), title: 'Lớp HQ2' };
    const quizA = (mode: string) => ({ title: 'Đáp án A', type: 'quiz', points: 10, scoring_mode: mode, content: { questions: [{ q: 'c1', options: ['a', 'b'], answer: 0 }, { q: 'c2', options: ['a', 'b'], answer: 0 }] } });
    const essay = { title: 'Viết', type: 'short_answer', points: 10, scoring_mode: 'individual', content: { prompt: 'p' } };
    const make = async (tk: string, cls: string | null, mode: string, tasks: any[]) => {
      const s = await api('/api/teacher/sessions', { t: tk, body: { title: 'HQ', class_id: cls } });
      const r = await api(`/api/teacher/sessions/${s.id}`, { t: tk, method: 'PUT', body: { title: 'HQ', class_id: cls, device_mode: mode, stations: [{ name: 'g1', tasks }, { name: 'g2', tasks }] } });
      assert.equal(r.status, 200, r.error); await api(`/api/teacher/sessions/${s.id}/open`, { t: tk, body: {} });
      return s.id as string;
    };
    const kid = (sub: string, name: string, phien: string, c: any, li: string) => launch(sub, { name, [C + 'message_type']: 'LtiResourceLinkRequest', [C + 'roles']: [ROLE + 'Learner'], [C + 'context']: c, [C + 'custom']: { phien }, ...ags(li) });
    const total = async (tk: string, ses: string, name: string) => (await api(`/api/teacher/sessions/${ses}/report`, { t: tk })).students.find((x: any) => x.display_name === name)?.total;
    const HT = tokenOf((await launch('hq-gv1', { ...teacherClaims(L1), name: 'Cô Một' })).loc);
    const cls = (await api('/api/teacher/me', { t: HT })).classes[0].id;
    const ses = await make(HT, cls, 'shared', [quizA('individual'), quizA('group_equal'), essay]);
    for (const [s, n] of [['hq-a', 'Em An'], ['hq-b', 'Em Bình'], ['hq-c', 'Em Chi']]) await kid(s, n, ses, L1, 'hq-li');
    await api(`/api/teacher/sessions/${ses}/groups`, { t: HT, body: { count: 1, mode: 'random' } });
    await api(`/api/teacher/sessions/${ses}/start`, { t: HT, body: {} });
    const A = tokenOf((await kid('hq-a', 'Em An', ses, L1, 'hq-li')).loc);
    const B = tokenOf((await kid('hq-b', 'Em Bình', ses, L1, 'hq-li')).loc);
    const stA = await api('/api/me/state', { t: A }), stB = await api('/api/me/state', { t: B });
    const [ti, tg, te] = stA.tasks, idOf = (n: string) => stA.group.members.find((m: any) => m.name === n).id;

    await t('Câu bỏ trống không được điểm dù đáp án là A', async () => {
      for (const c of [[null, null], ['', ''], []]) assert.equal((await api('/api/me/submit', { t: A, body: { task_id: ti.id, answer: { choices: c } } })).score, 0);
      assert.equal((await api('/api/me/submit', { t: A, body: { task_id: ti.id, answer: { choices: [0, null] } } })).score, 5);
    });
    await t('Hai em cùng nhóm mở trên 2 máy: mỗi máy giữ đúng người, điểm không lẫn', async () => {
      assert.equal(stA.group.active_student_id, idOf('Em An')); assert.equal(stB.group.active_student_id, idOf('Em Bình'));
      await api('/api/me/submit', { t: A, body: { task_id: ti.id, answer: { choices: [0, 0] } } });
      assert.equal(await total(HT, ses, 'Em An'), 10); assert.equal(await total(HT, ses, 'Em Bình'), 0);
    });
    await t('Bài lưu lúc mất mạng tính cho bạn đã làm, không tính cho bạn cầm máy sau', async () => {
      const B2 = (await api('/api/me/switch', { t: B, body: { student_id: idOf('Em Chi') } })).token;
      const r = await api('/api/me/submit', { t: B2, body: { task_id: ti.id, answer: { choices: [0, 1] }, student_id: idOf('Em Bình'), client_id: 'hq-off' } });
      assert.equal(r.score, 5, r.error);
      assert.equal(await total(HT, ses, 'Em Bình'), 5); assert.equal(await total(HT, ses, 'Em Chi'), 0);
      assert.equal((await api('/api/me/submit', { t: B2, body: { task_id: ti.id, answer: { choices: [0, 0] }, student_id: randomUUID() } })).status, 400);
    });
    await t('Bạn chưa từng tự mở bài vẫn được gửi điểm nhóm về đúng cột; em vắng không bị gửi điểm 0', async () => {
      const s = await make(HT, cls, 'shared', [quizA('group_equal')]);
      await api(`/api/teacher/sessions/${s}/groups`, { t: HT, body: { count: 1, mode: 'random' } });
      await api(`/api/teacher/sessions/${s}/start`, { t: HT, body: {} });
      const X = tokenOf((await kid('hq-a', 'Em An', s, L1, 'hq-nhom')).loc);
      P.scores.length = 0;
      await api(`/api/teacher/sessions/${s}/lti/flush`, { t: HT, body: {} });
      assert.equal(P.scores.length, 0, 'chưa ai làm bài mà đã gửi điểm');
      const tk1 = (await api('/api/me/state', { t: X })).tasks[0].id;
      assert.equal((await api('/api/me/submit', { t: X, body: { task_id: tk1, answer: { choices: [0, 0] } } })).score, 10);
      await api(`/api/teacher/sessions/${s}/end`, { t: HT, body: {} });
      for (const sub of ['hq-a', 'hq-b', 'hq-c']) { const l = P.scores.filter((q) => q.userId === sub).at(-1); assert.ok(l, 'thiếu điểm ' + sub); assert.equal(l.scoreGiven, 10); assert.match(l.url, /hq-nhom/); }
    });
    await t('Hết phiên không ai làm: em đã mở nhận 0, em vắng không bị gửi 0', async () => {
      const s = await make(HT, cls, 'individual', [quizA('individual')]);
      await kid('hq-a', 'Em An', s, L1, 'hq-vang');
      await api(`/api/teacher/sessions/${s}/groups`, { t: HT, body: { count: 1, mode: 'random' } });
      await api(`/api/teacher/sessions/${s}/start`, { t: HT, body: {} });
      P.scores.length = 0; await api(`/api/teacher/sessions/${s}/end`, { t: HT, body: {} });
      assert.deepEqual(P.scores.map((q) => [q.userId, q.scoreGiven]), [['hq-a', 0]]);
    });
    await t('Thầy/cô thứ hai của lớp mở từ OPEN-EDU: thấy lớp, tạo phiên được; phiên của người khác vẫn được bảo vệ', async () => {
      const T2b = tokenOf((await launch('hq-gv2', { ...teacherClaims(L1), name: 'Thầy Hai' })).loc);
      assert.equal((await api(`/api/teacher/classes/${cls}`, { t: T2b })).status, 200);
      assert.equal((await api('/api/teacher/me', { t: T2b })).classes.length, 1);
      assert.equal((await api('/api/teacher/sessions', { t: T2b, body: { title: 'Của thầy Hai', class_id: cls } })).status, 200);
      assert.equal((await api(`/api/teacher/sessions/${ses}/live`, { t: T2b })).status, 403);
      assert.equal((await api(`/api/teacher/sessions/${ses}`, { t: T2b, method: 'DELETE' })).status, 403);
      const T3b = tokenOf((await launch('hq-gv3', { ...teacherClaims(L2), name: 'Cô Ba' })).loc);
      assert.equal((await api(`/api/teacher/classes/${cls}`, { t: T3b })).status, 404);
      const S = tokenOf((await kid('hq-a', 'Em An', ses, L1, 'hq-li')).loc);
      assert.equal((await api(`/api/teacher/classes/${cls}`, { t: S })).status, 401);
    });
    await t('Giao một phiên cho 2 lớp: lớp đầu vẫn mở đúng bài, lớp sau nhận bản sao', async () => {
      const src = await make(HT, null, 'individual', [quizA('individual')]);
      const pick = async (c: any) => {
        const l = await launch('hq-gv1', { ...teacherClaims(c), name: 'Cô Một', [C + 'message_type']: 'LtiDeepLinkingRequest', 'https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings': { deep_link_return_url: `${PLATFORM}/dl`, accept_multiple: true } });
        const m = /#\/lti\/([^/]+)\/chon-bai\/(.+)$/.exec(l.loc)!;
        const go = () => api('/api/teacher/deeplink', { t: m[1], body: { ticket: m[2], session_ids: [src] } });
        const rs = await Promise.all([go(), go()]);   // bấm đúp
        assert.equal(rs.filter((x) => x.status === 200).length, 1);
        const { payload } = await jwtVerify(rs.find((x) => x.status === 200)!.jwt, toolJwks);
        return (payload['https://purl.imsglobal.org/spec/lti-dl/claim/content_items'] as any[])[0].custom.phien as string;
      };
      assert.equal(await pick(L1), src);
      const n0 = (await db`select count(*)::int n from sessions`)[0].n;
      const copy = await pick(L2); assert.notEqual(copy, src);
      assert.equal((await db`select count(*)::int n from sessions`)[0].n, n0 + 1);
      const r = await kid('hq-a', 'Em An', src, L1, 'hq-src'); assert.equal(r.status, 302, r.html);
      const [lk] = await db`select session_id from lti_links where sub = 'hq-a' and lineitem like '%hq-src'`; assert.equal(lk.session_id, src);
      const full = await api(`/api/teacher/sessions/${copy}`, { t: HT }); assert.equal(full.stations[0].tasks[0].content.questions[0].answer, 0);
    });
    await t('Bài trỏ tới phiên không thuộc lớp → báo rõ, không đưa sang phiên khác', async () => {
      const r = await kid('hq-a', 'Em An', randomUUID(), L1, 'hq-la'); assert.doesNotMatch(r.loc, /#\/lti\//);
      assert.equal((await db`select 1 from lti_links where lineitem like '%hq-la'`).length, 0);
      assert.doesNotMatch((await kid('hq-a', 'Em An', 'khong-phai-uuid', L1, 'hq-la')).loc, /#\/lti\//);
    });
    await t('Hết phiên vẫn chấm được bài chờ, điểm mới gửi về OPEN-EDU; ô điểm trống bị từ chối', async () => {
      assert.equal((await api('/api/me/submit', { t: A, body: { task_id: te.id, answer: { text: 'Bài viết' } } })).status, 'pending');
      await api(`/api/teacher/sessions/${ses}/end`, { t: HT, body: {} });
      assert.equal((await api(`/api/teacher/sessions/${ses}/live`, { t: HT })).pending_grading, 1);
      assert.equal((await api(`/api/teacher/sessions/${ses}/report`, { t: HT })).pending_grading, 1);
      const [sb] = (await api(`/api/teacher/sessions/${ses}/submissions?status=pending`, { t: HT })).submissions;
      for (const score of ['', null, undefined]) assert.equal((await api(`/api/teacher/submissions/${sb.id}/grade`, { t: HT, body: { score } })).status, 400);
      P.scores.length = 0;
      assert.equal((await api(`/api/teacher/submissions/${sb.id}/grade`, { t: HT, body: { score: 7 } })).status, 200);
      assert.equal((await api(`/api/teacher/sessions/${ses}/report`, { t: HT })).pending_grading, 0);
      const l = P.scores.filter((q) => q.userId === 'hq-a').at(-1); assert.equal(l.scoreGiven, 17); assert.equal(l.gradingProgress, 'FullyGraded');
    });
  }
} catch (e) {
  console.error('LỖI NGOÀI DỰ KIẾN', e);
  results.push({ group: 'khác', name: 'Lỗi ngoài dự kiến', ok: false, err: String(e) });
} finally {
  platform.close(); app.close(); await db.end(); await sql().end();
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n══════ KẾT QUẢ: ${pass}/${results.length} tình huống đạt ══════`);
  for (const r of results.filter((x) => !x.ok)) console.log(`✘ [${r.group}] ${r.name}: ${r.err}`);
  const { writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  writeFileSync(`${tmpdir()}/gochoc-full-results.json`, JSON.stringify(results, null, 1));
  process.exitCode = pass === results.length ? 0 : 1;
}
