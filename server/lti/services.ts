import { SignJWT } from 'jose';
import { createHash, randomUUID } from 'node:crypto';
import { sql } from '../db.js';
import { env } from '../env.js';
import { HttpError } from '../http.js';
import { findRegistration, toolKeys, type Registration } from './config.js';
import { CLAIM } from './claims.js';
import { duplicateSession } from '../domain.js';

const SCOPES = [
  'https://purl.imsglobal.org/spec/lti-ags/scope/score',
  'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem',
  'https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly',
  'https://open-edu.vn/lti/scope/xapi',
];

// ── Access token (OAuth2 client_credentials + client_assertion kí RS256) ──
const tokenCache = new Map<string, { token: string; exp: number; scope: string }>();
const tokenPending = new Map<string, Promise<string>>();   // gửi song song vẫn chỉ xin 1 mã

async function accessToken(reg: Registration, wantXapi: boolean): Promise<string> {
  const key = `${reg.issuer}|${reg.clientId}|${wantXapi}`;
  const hit = tokenCache.get(key);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  let p = tokenPending.get(key);
  if (!p) { p = requestToken(reg, wantXapi, key).finally(() => tokenPending.delete(key)); tokenPending.set(key, p); }
  return p;
}

async function requestToken(reg: Registration, wantXapi: boolean, key: string): Promise<string> {
  const { priv, kid } = await toolKeys();
  const assertion = await new SignJWT({})
    .setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' })
    .setIssuer(reg.clientId).setSubject(reg.clientId).setAudience(reg.authAudience)
    .setIssuedAt().setExpirationTime('5m').setJti(randomUUID())
    .sign(priv);
  const scopes = wantXapi ? SCOPES : SCOPES.filter((s) => !s.includes('open-edu.vn'));
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
    client_assertion: assertion,
    scope: scopes.join(' '),
  });
  const r = await fetch(reg.authTokenUrl, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(8000) });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`Xin access token lỗi ${r.status}: ${j.error_description || j.error || ''}`.trim());
  tokenCache.set(key, { token: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000, scope: j.scope || '' });
  return j.access_token;
}

// ── Deep Linking: thầy/cô chọn phiên → trả về nền tảng ──────────
export async function buildDeepLinkResponse(ticket: string, teacherId: string, sessionIds: string[]) {
  const db = sql();
  const [t] = await db`select payload from lti_tickets where ticket = ${ticket} and state = 'deeplink' and used = false and created_at > now() - interval '1 hour'`;
  if (!t || t.payload.teacher_id !== teacherId) throw new HttpError(400, 'Phiên chọn bài đã hết hạn. Thầy/cô mở lại “Chọn bài trong app” nhé.');
  const s = t.payload.settings;
  if (!sessionIds.length) throw new HttpError(400, 'Chưa chọn phiên nào.');
  if (!s.accept_multiple && sessionIds.length > 1) throw new HttpError(400, 'Nền tảng chỉ nhận 1 bài mỗi lần.');
  const rows = await db`
    select s.id, s.title, s.subject, s.class_id, coalesce(sum(t.points), 0)::int pts
    from sessions s left join stations st on st.session_id = s.id left join tasks t on t.station_id = st.id
    where s.id in ${db(sessionIds)} and s.teacher_id = ${teacherId}
    group by s.id order by s.created_at`;
  if (!rows.length) throw new HttpError(400, 'Không tìm thấy phiên đã chọn.');
  // Vé chỉ dùng 1 lần: giữ vé trước khi tạo bản sao, để bấm hai lần không sinh phiên thừa
  const [mine] = await db`update lti_tickets set used = true where ticket = ${ticket} and used = false returning ticket`;
  if (!mine) throw new HttpError(400, 'Phiên chọn bài đã hết hạn. Thầy/cô mở lại “Chọn bài trong app” nhé.');
  const cls = t.payload.class_id as string | null;
  if (cls) for (const r of rows) {
    if (r.class_id === cls) continue;
    // Phiên đang thuộc lớp khác → giao BẢN SAO. Chuyển phiên sang lớp mới thì HS lớp cũ không mở được nữa.
    if (r.class_id) r.id = await duplicateSession(r.id, teacherId, cls, r.title);
    // Phiên chưa gắn lớp → gắn vào lớp của nền tảng để HS lớp đó mở được
    else await db`update sessions set class_id = ${cls} where id = ${r.id} and teacher_id = ${teacherId}`;
  }
  const items = rows.slice(0, 50).map((r) => ({
    type: 'ltiResourceLink',
    title: `Góc học: ${r.title}`.slice(0, 200),
    text: r.subject || undefined,
    url: `${env.appUrl}/lti/launch`,
    custom: { phien: r.id },
    lineItem: { scoreMaximum: Math.max(1, r.pts), label: r.title.slice(0, 100), resourceId: `phien-${r.id}`, tag: 'goc-hoc' },
    iframe: {},
  }));
  const reg = findRegistration(t.payload.iss, t.payload.client_id);
  const { priv, kid } = await toolKeys();
  const jwt = await new SignJWT({
    nonce: randomUUID(),
    'https://purl.imsglobal.org/spec/lti/claim/message_type': 'LtiDeepLinkingResponse',
    'https://purl.imsglobal.org/spec/lti/claim/version': '1.3.0',
    'https://purl.imsglobal.org/spec/lti/claim/deployment_id': t.payload.deployment_id,
    ...(s.data ? { 'https://purl.imsglobal.org/spec/lti-dl/claim/data': s.data } : {}),
    'https://purl.imsglobal.org/spec/lti-dl/claim/msg': `Đã chọn ${items.length} phiên GócHọc`,
    'https://purl.imsglobal.org/spec/lti-dl/claim/content_items': items,
  })
    .setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' })
    .setIssuer(reg.clientId).setAudience(reg.issuer).setIssuedAt().setExpirationTime('10m')
    .sign(priv);
  return { returnUrl: s.deep_link_return_url as string, jwt };
}

// ── Hàng đợi gửi về nền tảng ────────────────────────────────────
export const uuidFrom = (s: string) => {
  const h = createHash('sha256').update(s).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

// Ghi cột điểm của phiên cho MỌI em trong lớp có tài khoản trên nền tảng (cột điểm là của bài, không của riêng em nào).
// isPage = mở đúng bài đã giao → cột điểm chắc chắn đúng, được thay cột cũ; mở cả app thì chỉ điền khi còn trống.
export async function linkClass(sessionId: string, classId: string, reg: Registration, claims: Record<string, any>, isPage: boolean) {
  const ags = claims[CLAIM.ags] || {}, xapi = claims[CLAIM.xapi] || {};
  if (!ags.lineitem && !xapi.endpoint) return;
  // order by: các em mở cùng lúc luôn khóa dòng theo một thứ tự, không khóa chéo nhau
  await sql()`
    insert into lti_links (student_id, session_id, iss, client_id, sub, context_id, lineitem, lineitems, xapi_endpoint)
    select st.id, ${sessionId}, st.lti_iss, ${reg.clientId}, st.lti_sub, ${String(claims[CLAIM.context]?.id ?? '')}, ${ags.lineitem || null}, ${ags.lineitems || null}, ${xapi.endpoint || null}
    from students st where st.class_id = ${classId} and st.lti_iss = ${reg.issuer} and st.lti_sub is not null order by st.id
    on conflict (student_id, session_id) do update set
      lineitem = case when ${isPage} then coalesce(excluded.lineitem, lti_links.lineitem) else coalesce(lti_links.lineitem, excluded.lineitem) end,
      lineitems = coalesce(excluded.lineitems, lti_links.lineitems), xapi_endpoint = coalesce(excluded.xapi_endpoint, lti_links.xapi_endpoint),
      sub = excluded.sub, updated_at = now()`;
}

// Em được thêm vào lớp sau khi bài đã mở: chép cột điểm từ bạn cùng phiên
export async function fillLinks(sessionId: string) {
  await sql()`
    insert into lti_links (student_id, session_id, iss, client_id, sub, context_id, lineitem, lineitems, xapi_endpoint)
    select st.id, l.session_id, l.iss, l.client_id, st.lti_sub, l.context_id, l.lineitem, l.lineitems, l.xapi_endpoint
    from (select * from lti_links where session_id = ${sessionId} order by updated_at desc limit 1) l
    join sessions s on s.id = l.session_id
    join students st on st.class_id = s.class_id and st.lti_iss = l.iss and st.lti_sub is not null
    order by st.id
    on conflict do nothing`;
}

// Tổng điểm của 1 HS trong 1 phiên → 1 điểm AGS (gửi lại thì nền tảng cập nhật, không nhân đôi)
export async function queueSessionScore(sessionId: string, studentIds: string[]) {
  if (!studentIds.length) return;
  const db = sql();
  const links = await db`select * from lti_links where session_id = ${sessionId} and student_id in ${db(studentIds)} and lineitem is not null`;
  if (!links.length) return;
  const [ses] = await db`select title, status from sessions where id = ${sessionId}`;
  const [{ max }] = await db`
    select coalesce(sum(t.points), 0)::numeric max from tasks t join stations st on st.id = t.station_id where st.session_id = ${sessionId}`;
  for (const l of links) {
    const [agg] = await db`
      select coalesce(sum(score), 0)::numeric got, count(*)::int n,
             (select count(*)::int from submissions sb where sb.session_id = ${sessionId} and sb.status = 'pending' and ${l.student_id} = any(sb.submitted_for)) pending,
             exists (select 1 from submissions sb where sb.session_id = ${sessionId} and ${l.student_id} = any(sb.submitted_for))
               or exists (select 1 from lti_outbox o where o.dedupe_key = ${'score:' + l.student_id + ':' + sessionId}) took_part
      from score_entries where session_id = ${sessionId} and student_id = ${l.student_id}`;
    const ended = ses.status === 'ended';
    // Em vắng không bị gửi điểm 0; em đã mở bài mà không làm thì nhận 0 khi hết phiên
    if (!agg.n && !agg.took_part && !(ended && l.opened_at)) continue;
    const body = {
      userId: l.sub,
      scoreGiven: Math.round(Number(agg.got) * 100) / 100,
      scoreMaximum: Math.max(1, Number(max)),
      comment: `GócHọc AI – ${ses.title}: ${agg.n} nhiệm vụ đã chấm${agg.pending ? `, ${agg.pending} bài chờ thầy/cô chấm` : ''}`,
      activityProgress: ended ? 'Completed' : 'InProgress',
      gradingProgress: agg.pending ? 'PendingManual' : ended ? 'FullyGraded' : 'Pending',
      timestamp: new Date().toISOString(),
    };
    await db`
      insert into lti_outbox (kind, student_id, session_id, iss, client_id, url, body, dedupe_key)
      values ('score', ${l.student_id}, ${sessionId}, ${l.iss}, ${l.client_id}, ${l.lineitem.replace(/\/$/, '') + '/scores'}, ${db.json(body)}, ${'score:' + l.student_id + ':' + sessionId})
      on conflict (dedupe_key) do update set url = excluded.url, body = excluded.body, sent_at = null, attempts = 0, last_error = null, created_at = now()`;
  }
}

export interface XapiItem {
  studentId: string;
  sessionId: string;
  key: string;            // khóa duy nhất → mã câu (không ghi trùng)
  verb: 'answered' | 'completed';
  objectId: string;
  name: string;
  skills?: string[];
  result: Record<string, unknown>;
}

export async function queueXapi(items: XapiItem[]) {
  if (!items.length) return;
  const db = sql();
  const ids = [...new Set(items.map((i) => i.studentId))];
  const sesIds = [...new Set(items.map((i) => i.sessionId))];
  const links = await db`select * from lti_links where student_id in ${db(ids)} and session_id in ${db(sesIds)} and xapi_endpoint is not null`;
  for (const it of items) {
    const l = links.find((x) => x.student_id === it.studentId && x.session_id === it.sessionId);
    if (!l) continue;
    const id = uuidFrom(it.key);
    const stmt = {
      id,
      actor: { account: { homePage: 'open-edu', name: l.sub } },
      verb: { id: `http://adlnet.gov/expapi/verbs/${it.verb}`, display: { 'vi-VN': it.verb === 'answered' ? 'đã trả lời' : 'đã hoàn thành' } },
      object: {
        id: it.objectId,
        definition: {
          name: { 'vi-VN': it.name.slice(0, 200) },
          ...(it.skills?.length ? { extensions: { 'https://open-edu.vn/xapi/skills': it.skills.slice(0, 10) } } : {}),
        },
      },
      result: it.result,
      timestamp: new Date().toISOString(),
    };
    await db`
      insert into lti_outbox (kind, student_id, session_id, iss, client_id, url, body, dedupe_key)
      values ('xapi', ${it.studentId}, ${it.sessionId}, ${l.iss}, ${l.client_id}, ${l.xapi_endpoint.replace(/\/$/, '') + '/statements'}, ${db.json(stmt as any)}, ${'xapi:' + id})
      on conflict (dedupe_key) do update set body = excluded.body, sent_at = null, attempts = 0`;
  }
}

// Gửi hàng đợi (gọi sau mỗi lần nộp bài, khi kết thúc phiên, hoặc khi thầy/cô bấm “Gửi lại”)
export async function flushOutbox(opts: { sessionId?: string; budgetMs?: number } = {}) {
  if (!env.ltiConfig || !env.ltiPrivateKey) return { sent: 0, failed: 0, skipped: true };
  const db = sql();
  const deadline = Date.now() + (opts.budgetMs ?? 6000);
  const rows = await db`
    select *, created_at::text ver from lti_outbox
    where sent_at is null and attempts < 8 ${opts.sessionId ? db`and session_id = ${opts.sessionId}` : db``}
    order by created_at limit 200`;
  let sent = 0, failed = 0;
  // điểm: từng dòng; xAPI: gom theo endpoint, tối đa 50 câu/lần
  const groups = new Map<string, any[]>();
  for (const r of rows) {
    const k = r.kind === 'score' ? `score|${r.id}` : `xapi|${r.iss}|${r.client_id}|${r.url}`;
    const arr = groups.get(k) || [];
    if (arr.length < 50) arr.push(r);
    groups.set(k, arr);
  }
  const send = async (batch: any[], isX: boolean): Promise<void> => {
    if (Date.now() > deadline) return;
    const first = batch[0];
    try {
      const reg = findRegistration(first.iss, first.client_id);
      const token = await accessToken(reg, isX);
      const r = await fetch(first.url, {
        method: 'POST',
        headers: isX
          ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Experience-API-Version': '1.0.3' }
          : { Authorization: `Bearer ${token}`, 'Content-Type': 'application/vnd.ims.lis.v1.score+json' },
        body: JSON.stringify(isX ? batch.map((b) => b.body) : first.body),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) {
        const text = (await r.text()).slice(0, 300);
        // Nền tảng từ chối cả gói vì 1 em (vd. đã chuyển lớp) → gửi riêng từng em để bạn khác không mất dữ liệu
        const byStudent = new Map<string, any[]>();
        for (const b of batch) byStudent.set(b.student_id, [...(byStudent.get(b.student_id) || []), b]);
        if (isX && (r.status === 400 || r.status === 403) && byStudent.size > 1) {
          for (const part of byStudent.values()) await send(part, true);
          return;
        }
        throw new Error(`${r.status} ${text}`);
      }
      // Chỉ đánh dấu đã gửi nếu điểm chưa đổi trong lúc gửi; đã đổi thì để lần sau gửi bản mới
      if (isX) await db`update lti_outbox set sent_at = now(), last_error = null where id in ${db(batch.map((b) => b.id))}`;
      else await db`update lti_outbox set sent_at = now(), last_error = null where id = ${first.id} and created_at::text = ${first.ver}`;
      sent += batch.length;
    } catch (e: any) {
      failed += batch.length;
      await db`update lti_outbox set attempts = attempts + 1, last_error = ${String(e?.message || e).slice(0, 500)} where id in ${db(batch.map((b) => b.id))}`;
    }
  };
  // Gửi 5 mục cùng lúc: cả lớp nhận điểm kịp trong thời gian cho phép khi kết thúc phiên
  const jobs = [...groups];
  await Promise.all(Array.from({ length: Math.min(5, jobs.length) }, async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) await send(j[1], j[0].startsWith('xapi'));
  }));
  return { sent, failed, skipped: false };
}
