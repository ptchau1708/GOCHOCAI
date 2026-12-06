import { SignJWT } from 'jose';
import { createHash, randomUUID } from 'node:crypto';
import { sql } from '../db.js';
import { env } from '../env.js';
import { HttpError } from '../http.js';
import { findRegistration, toolKeys, type Registration } from './config.js';

const SCOPES = [
  'https://purl.imsglobal.org/spec/lti-ags/scope/score',
  'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem',
  'https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly',
  'https://open-edu.vn/lti/scope/xapi',
];

// ── Access token (OAuth2 client_credentials + client_assertion kí RS256) ──
const tokenCache = new Map<string, { token: string; exp: number; scope: string }>();

async function accessToken(reg: Registration, wantXapi: boolean): Promise<string> {
  const key = `${reg.issuer}|${reg.clientId}|${wantXapi}`;
  const hit = tokenCache.get(key);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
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
    select s.id, s.title, s.subject, coalesce(sum(t.points), 0)::int pts
    from sessions s left join stations st on st.session_id = s.id left join tasks t on t.station_id = st.id
    where s.id in ${db(sessionIds)} and s.teacher_id = ${teacherId}
    group by s.id order by s.created_at`;
  if (!rows.length) throw new HttpError(400, 'Không tìm thấy phiên đã chọn.');
  if (t.payload.class_id) {
    // gắn phiên vào lớp của nền tảng để HS lớp đó mở được
    await db`update sessions set class_id = ${t.payload.class_id} where id in ${db(rows.map((r) => r.id))} and teacher_id = ${teacherId}`;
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
  await db`update lti_tickets set used = true where ticket = ${ticket}`;
  return { returnUrl: s.deep_link_return_url as string, jwt };
}

// ── Hàng đợi gửi về nền tảng ────────────────────────────────────
export const uuidFrom = (s: string) => {
  const h = createHash('sha256').update(s).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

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
             (select count(*)::int from submissions sb where sb.session_id = ${sessionId} and sb.status = 'pending' and ${l.student_id} = any(sb.submitted_for)) pending
      from score_entries where session_id = ${sessionId} and student_id = ${l.student_id}`;
    const ended = ses.status === 'ended';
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
      on conflict (dedupe_key) do update set body = excluded.body, sent_at = null, attempts = 0, last_error = null, created_at = now()`;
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
    select * from lti_outbox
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
  for (const [k, batch] of groups) {
    if (Date.now() > deadline) break;
    const first = batch[0];
    try {
      const reg = findRegistration(first.iss, first.client_id);
      const isX = k.startsWith('xapi');
      const token = await accessToken(reg, isX);
      const r = await fetch(first.url, {
        method: 'POST',
        headers: isX
          ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Experience-API-Version': '1.0.3' }
          : { Authorization: `Bearer ${token}`, 'Content-Type': 'application/vnd.ims.lis.v1.score+json' },
        body: JSON.stringify(isX ? batch.map((b) => b.body) : first.body),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 300)}`);
      await db`update lti_outbox set sent_at = now(), last_error = null where id in ${db(batch.map((b) => b.id))}`;
      sent += batch.length;
    } catch (e: any) {
      failed += batch.length;
      await db`update lti_outbox set attempts = attempts + 1, last_error = ${String(e?.message || e).slice(0, 500)} where id in ${db(batch.map((b) => b.id))}`;
    }
  }
  return { sent, failed, skipped: false };
}
