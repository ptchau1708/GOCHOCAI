import { jwtVerify, decodeJwt } from 'jose';
import { sql } from '../db.js';
import { env } from '../env.js';
import { randomToken } from '../auth.js';
import { HttpError, esc, getCookies, messagePage, readBody, redirect, sendHtml, type Req, type Res } from '../http.js';
import { findRegistration, platformJwks } from './config.js';
import { processLaunch } from './launch.js';
import { CLAIM } from './claims.js';
export { CLAIM };


const launchUrl = () => `${env.appUrl}/lti/launch`;
const cookieName = (state: string) => `ltis_${state.slice(0, 20)}`;

function lowerOrigin(u: string) { try { return new URL(u).origin; } catch { return ''; } }
// JSON an toàn để nhúng trong <script> (chặn chèn "</script>")
const js = (v: unknown) => JSON.stringify(v).replace(/[<>&\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

// ── Bước 1–2: nền tảng gọi Login URL → app chuyển về trang auth của nền tảng ──
export async function ltiLogin(req: Req, res: Res) {
  const url = new URL(req.url || '/', env.appUrl);
  const params = new URLSearchParams(url.search);
  if (req.method === 'POST') {
    const { form } = await readBody(req);
    form?.forEach((v, k) => params.set(k, v));
  }
  const iss = params.get('iss');
  const loginHint = params.get('login_hint');
  const target = params.get('target_link_uri') || launchUrl();
  if (!iss || !loginHint) throw new HttpError(400, 'Thiếu iss hoặc login_hint.');
  const reg = findRegistration(iss, params.get('client_id'));
  if (lowerOrigin(target) !== lowerOrigin(env.appUrl)) throw new HttpError(400, 'target_link_uri không thuộc app này.');

  const state = randomToken(24);
  const nonce = randomToken(24);
  const rawTarget = params.get('lti_storage_target');
  // tên khung lưu trữ: chỉ chữ, số, gạch — chặn chèn mã
  const storageTarget = rawTarget && /^[A-Za-z0-9_-]{1,64}$/.test(rawTarget) ? rawTarget : null;
  await sql()`insert into lti_states (state, nonce, iss, client_id, storage_target)
              values (${state}, ${nonce}, ${reg.issuer}, ${reg.clientId}, ${storageTarget})`;
  // dọn state cũ
  await sql()`delete from lti_states where created_at < now() - interval '1 day'`;
  await sql()`delete from lti_tickets where created_at < now() - interval '2 days'`;

  const auth = new URL(reg.authLoginUrl);
  const q: Record<string, string> = {
    scope: 'openid', response_type: 'id_token', response_mode: 'form_post', prompt: 'none',
    client_id: reg.clientId, redirect_uri: launchUrl(), login_hint: loginHint, state, nonce,
  };
  const mh = params.get('lti_message_hint');
  if (mh) q.lti_message_hint = mh;
  for (const [k, v] of Object.entries(q)) auth.searchParams.set(k, v);

  // Cookie gắn với trình duyệt (đi được khi mở ở thẻ mới). Trong khung trên Safari/iPad cookie bị chặn
  // → dùng thêm kho lưu trữ của nền tảng (1EdTech LTI Client Side postMessages).
  const cookie = `${cookieName(state)}=${state}; Path=/lti; Max-Age=600; HttpOnly; Secure; SameSite=None`;
  if (!storageTarget) return redirect(res, auth.toString(), { 'Set-Cookie': cookie });

  const platformOrigin = lowerOrigin(reg.authLoginUrl);
  sendHtml(res, 200, `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Đang mở GócHọc AI…</title></head>
<body style="font-family:system-ui;text-align:center;padding-top:40px">🦉 Đang mở GócHọc AI…
<script>
(function(){
  var target = ${js(storageTarget)} === '_parent' ? window.parent : (window.parent.frames[${js(storageTarget)}] || window.parent);
  var origin = ${js(platformOrigin)};
  var next = ${js(auth.toString())};
  var done = false;
  function go(){ if(!done){ done = true; window.location.replace(next); } }
  window.addEventListener('message', function(e){
    if (e.origin !== origin || !e.data || e.data.message_id !== 'gochoc-put') return;
    go();
  });
  try { target.postMessage({ subject: 'lti.put_data', message_id: 'gochoc-put', key: 'state-' + ${js(state)}, value: ${js(nonce)} }, origin); } catch (e) {}
  setTimeout(go, 1500);
})();
</script></body></html>`, { 'Set-Cookie': cookie });
}

// ── Bước 5: nền tảng gửi id_token về Launch URL ─────────────────
export async function ltiLaunch(req: Req, res: Res) {
  const { json } = await readBody(req);
  const idToken = String(json?.id_token || '');
  const state = String(json?.state || '');
  if (!idToken || !state) throw new HttpError(400, 'Thiếu id_token hoặc state.');

  // Tìm nền tảng theo iss/aud chưa kiểm, rồi KIỂM ĐỦ bằng khóa công khai của nền tảng
  let unverified: Record<string, any>;
  try { unverified = decodeJwt(idToken); } catch { throw new HttpError(400, 'id_token hỏng.'); }
  const aud = Array.isArray(unverified.aud) ? unverified.aud[0] : unverified.aud;
  const reg = findRegistration(String(unverified.iss), String(unverified.azp || aud || ''));

  const db = sql();
  const [st] = await db`
    update lti_states set used = true
    where state = ${state} and used = false and created_at > now() - interval '10 minutes'
    returning nonce, iss, client_id, storage_target`;
  if (!st) throw new HttpError(400, 'State not found — phiên mở app đã hết hạn hoặc đã dùng. Thầy/cô hoặc em mở lại từ nền tảng nhé.');
  if (st.iss !== reg.issuer || st.client_id !== reg.clientId) throw new HttpError(400, 'state không khớp nền tảng.');

  let payload: Record<string, any>;
  try {
    ({ payload } = await jwtVerify(idToken, platformJwks(reg.keySetUrl), {
      issuer: reg.issuer, audience: reg.clientId, algorithms: ['RS256'], clockTolerance: 30,
    }));
  } catch (e: any) {
    throw new HttpError(401, 'Chữ kí id_token không hợp lệ: ' + (e?.code || e?.message || 'lỗi'));
  }
  if (payload.nonce !== st.nonce) throw new HttpError(401, 'nonce không khớp.');
  if (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== reg.clientId) throw new HttpError(401, 'azp không khớp.');
  if (payload[CLAIM.version] !== '1.3.0') throw new HttpError(400, 'Chỉ hỗ trợ LTI 1.3.0.');
  const dep = String(payload[CLAIM.deploymentId] ?? '');
  if (reg.deploymentIds.length && !reg.deploymentIds.includes(dep)) throw new HttpError(401, 'deployment_id chưa được khai.');
  const mt = payload[CLAIM.messageType];
  if (mt !== 'LtiResourceLinkRequest' && mt !== 'LtiDeepLinkingRequest') throw new HttpError(400, `Chưa hỗ trợ ${mt}.`);

  const cookies = getCookies(req);
  const clearCookie = `${cookieName(state)}=; Path=/lti; Max-Age=0; HttpOnly; Secure; SameSite=None`;
  if (cookies[cookieName(state)] === state || !st.storage_target) {
    // Có cookie gắn trình duyệt, hoặc nền tảng không có kho lưu trữ (chấp nhận nhờ state 1 lần + nonce đã kí)
    const dest = await processLaunch(payload, reg);
    return redirect(res, dest, { 'Set-Cookie': clearCookie });
  }

  // Không có cookie (Safari/iPad trong khung) → đối chiếu qua kho lưu trữ của nền tảng
  const ticket = randomToken(24);
  await db`insert into lti_tickets (ticket, state, payload) values (${ticket}, ${state}, ${db.json({ payload, iss: reg.issuer, client_id: reg.clientId } as any)})`;
  const target = st.storage_target as string;
  const origin = lowerOrigin(reg.authLoginUrl);
  sendHtml(res, 200, `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Đang mở GócHọc AI…</title></head>
<body style="font-family:system-ui;text-align:center;padding-top:40px">🦉 Đang kiểm tra…
<form id="f" method="post" action="${esc(env.appUrl)}/lti/finish"><input type="hidden" name="ticket" value="${esc(ticket)}"><input type="hidden" name="value" id="v"></form>
<script>
(function(){
  var target = ${js(target)} === '_parent' ? window.parent : (window.parent.frames[${js(target)}] || window.parent);
  var origin = ${js(origin)};
  window.addEventListener('message', function(e){
    if (e.origin !== origin || !e.data || e.data.message_id !== 'gochoc-get') return;
    document.getElementById('v').value = e.data.value || '';
    document.getElementById('f').submit();
  });
  target.postMessage({ subject: 'lti.get_data', message_id: 'gochoc-get', key: 'state-' + ${js(state)} }, origin);
  setTimeout(function(){ document.body.innerHTML = '<p>Không xác nhận được trình duyệt. Em bấm <b>Mở thẻ mới ↗</b> trên OPEN-EDU nhé.</p>'; }, 5000);
})();
</script></body></html>`);
}

export async function ltiFinish(req: Req, res: Res) {
  const { json } = await readBody(req);
  const db = sql();
  const [t] = await db`
    update lti_tickets set used = true
    where ticket = ${String(json?.ticket || '')} and used = false and created_at > now() - interval '5 minutes'
    returning state, payload`;
  if (!t) throw new HttpError(400, 'Vé mở app đã hết hạn. Em mở lại từ nền tảng nhé.');
  const [st] = await db`select nonce from lti_states where state = ${t.state}`;
  if (!st || String(json?.value || '') !== st.nonce) {
    return sendHtml(res, 403, messagePage('Không xác nhận được trình duyệt', 'Em bấm <b>Mở thẻ mới ↗</b> trên nền tảng rồi thử lại nhé.'));
  }
  const reg = findRegistration(t.payload.iss, t.payload.client_id);
  const dest = await processLaunch(t.payload.payload, reg);
  redirect(res, dest);
}
