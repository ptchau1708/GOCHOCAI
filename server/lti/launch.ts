import { sql } from '../db.js';
import { env } from '../env.js';
import { issueToken, randomToken } from '../auth.js';
import { HttpError } from '../http.js';
import { ensureInGroup } from '../domain.js';
import type { Registration } from './config.js';
import { CLAIM } from './claims.js';

const LIS = 'http://purl.imsglobal.org/vocab/lis/v2/';
function roleOf(roles: string[]): 'teacher' | 'student' | 'mentor' | 'other' {
  const has = (r: string) => roles.some((x) => x === LIS + 'membership#' + r || x === LIS + 'institution/person#' + r || x.endsWith('#' + r) || x === r);
  if (has('Instructor') || has('Administrator') || has('ContentDeveloper')) return 'teacher';
  if (has('Learner') || has('Student')) return 'student';
  if (has('Mentor')) return 'mentor';
  return 'other';
}

function nameOf(p: Record<string, any>) {
  return String(p.name || [p.family_name, p.given_name].filter(Boolean).join(' ') || p.given_name || 'Người dùng').slice(0, 80);
}

const page = (msg: string) => `${env.appUrl}/#/thong-bao/${encodeURIComponent(msg)}`;

// Xử lí id_token ĐÃ KIỂM: tạo/cập nhật GV, lớp, HS, rồi trả về địa chỉ để trình duyệt mở tiếp.
export async function processLaunch(p: Record<string, any>, reg: Registration): Promise<string> {
  const db = sql();
  const sub = String(p.sub || '');
  if (!sub) throw new HttpError(400, 'id_token thiếu sub (mã người dùng).');
  const roles: string[] = p[CLAIM.roles] || [];
  const role = roleOf(roles);
  const ctx = p[CLAIM.context] || {};
  const custom = p[CLAIM.custom] || {};
  const mt = p[CLAIM.messageType];
  const grade = Number(custom.grade) || 5;

  if (role === 'teacher') {
    const [t] = await db`
      insert into teachers (full_name, lti_iss, lti_sub) values (${nameOf(p)}, ${reg.issuer}, ${sub})
      on conflict (lti_iss, lti_sub) do update set full_name = excluded.full_name
      returning id`;
    let classId: string | null = null;
    if (ctx.id) {
      const [c] = await db`
        insert into classes (teacher_id, name, grade, lti_iss, lti_context_id)
        values (${t.id}, ${String(ctx.title || ctx.label || 'Lớp')}, ${grade}, ${reg.issuer}, ${String(ctx.id)})
        on conflict (lti_iss, lti_context_id) do update set name = excluded.name
        returning id, teacher_id`;
      classId = c.id;
    }
    const token = await issueToken({ k: 't', sub: t.id });

    if (mt === 'LtiDeepLinkingRequest') {
      const s = p[CLAIM.dlSettings];
      if (!s?.deep_link_return_url) throw new HttpError(400, 'Thiếu deep_linking_settings.');
      const ticket = randomToken(18);
      await db`insert into lti_tickets (ticket, state, payload, used) values (${ticket}, 'deeplink', ${db.json({
        teacher_id: t.id, class_id: classId, iss: reg.issuer, client_id: reg.clientId,
        deployment_id: String(p[CLAIM.deploymentId]), settings: s,
      } as any)}, false)`;
      return `${env.appUrl}/#/lti/${token}/chon-bai/${ticket}`;
    }

    const phien = String(custom.phien || '');
    if (phien) {
      const [ses] = await db`select id, teacher_id, class_id from sessions where id = ${phien}`;
      if (ses && (ses.teacher_id === t.id || (classId && ses.class_id === classId))) {
        if (ses.teacher_id !== t.id) {
          // GV khác của cùng lớp mở bài → thành đồng GV
          await db`insert into session_collaborators (session_id, teacher_id) values (${ses.id}, ${t.id}) on conflict do nothing`;
        }
        return `${env.appUrl}/#/lti/${token}/phien/${ses.id}`;
      }
    }
    return `${env.appUrl}/#/lti/${token}${classId ? `/lop/${classId}` : ''}`;
  }

  if (role === 'mentor') return page('Phụ huynh xem kết quả học của con ở OPEN-EDU (Hồ sơ học sinh → Hoạt động ở ứng dụng khác).');
  if (role !== 'student') return page('Tài khoản này chưa có vai trò học sinh hay giáo viên trong lớp.');
  if (mt !== 'LtiResourceLinkRequest') return page('Chỉ thầy/cô mới chọn bài được.');

  // ── Học sinh ──
  if (!ctx.id) return page('Bài này chưa gắn với lớp nào.');
  const [cls] = await db`select id from classes where lti_iss = ${reg.issuer} and lti_context_id = ${String(ctx.id)}`;
  if (!cls) return page('Thầy/cô cần mở GócHọc AI từ lớp này một lần trước, rồi em mở lại nhé.');
  const displayName = String(p.name || custom.username || 'Học sinh').slice(0, 80);
  const gender = ['male', 'female'].includes(String(custom.gender)) ? String(custom.gender) : 'other';
  const [stu] = await db`
    insert into students (class_id, display_name, gender, lti_iss, lti_sub)
    values (${cls.id}, ${displayName}, ${gender}, ${reg.issuer}, ${sub})
    on conflict (class_id, lti_iss, lti_sub) do update set display_name = excluded.display_name,
      gender = case when excluded.gender <> 'other' then excluded.gender else students.gender end
    returning id`;

  // Phiên: bài được giao (custom.phien) hoặc phiên đang mở gần nhất của lớp
  let ses: any;
  if (custom.phien) [ses] = await db`select id, device_mode, status from sessions where id = ${String(custom.phien)} and class_id = ${cls.id}`;
  if (!ses) [ses] = await db`select id, device_mode, status from sessions where class_id = ${cls.id} and status in ('lobby','running') order by created_at desc limit 1`;
  if (!ses) return page('Lớp em chưa có phiên học nào đang mở. Em chờ thầy/cô bắt đầu rồi mở lại nhé.');

  const ags = p[CLAIM.ags] || {};
  const xapi = p[CLAIM.xapi] || {};
  await db`
    insert into lti_links (student_id, session_id, iss, client_id, sub, context_id, lineitem, lineitems, xapi_endpoint)
    values (${stu.id}, ${ses.id}, ${reg.issuer}, ${reg.clientId}, ${sub}, ${String(ctx.id)}, ${ags.lineitem || null}, ${ags.lineitems || null}, ${xapi.endpoint || null})
    on conflict (student_id, session_id) do update set lineitem = coalesce(excluded.lineitem, lti_links.lineitem),
      lineitems = coalesce(excluded.lineitems, lti_links.lineitems), xapi_endpoint = coalesce(excluded.xapi_endpoint, lti_links.xapi_endpoint),
      sub = excluded.sub, updated_at = now()`;

  if (ses.status === 'ended') return `${env.appUrl}/#/lti/${await issueToken({ k: 's', sub: stu.id, ses: ses.id })}/ket-qua`;
  const groupId = await ensureInGroup(ses.id, stu.id);
  if (ses.device_mode === 'shared' && groupId) {
    const [g] = await db`update groups set active_student_id = ${stu.id} where id = ${groupId} returning device_token_ver`;
    await db`insert into switch_log (group_id, student_id, device_id) values (${groupId}, ${stu.id}, 'lti')`;
    return `${env.appUrl}/#/lti/${await issueToken({ k: 'g', grp: groupId, ses: ses.id, v: g.device_token_ver })}`;
  }
  return `${env.appUrl}/#/lti/${await issueToken({ k: 's', sub: stu.id, ses: ses.id })}`;
}
