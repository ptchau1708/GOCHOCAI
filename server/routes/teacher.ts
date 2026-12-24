import { sql } from '../db.js';
import { env } from '../env.js';
import { Router } from '../router.js';
import { bad, HttpError, notFound } from '../http.js';
import { checkPassword, hashPassword, issueToken, requireSessionOwner, requireSessionTeacher, requireTeacher } from '../auth.js';
import { duplicateSession, syncRosterFromOpenEdu, GROUP_EMOJI, GROUP_NAMES, clientIp, isUuid, overLimit, rateLimit, effectiveRound, makeGroups, newJoinCodes, roundEndsAt, stationIndexFor } from '../domain.js';
import { aiEnabled, botReply, generateQuiz, type BotContext } from '../ai.js';
import { applyScores, afterScoreChange, xapiForSubmission } from '../scoring.js';
import { buildDeepLinkResponse, fillLinks, flushOutbox, queueSessionScore } from '../lti/services.js';
import { registrations, toolKeys } from '../lti/config.js';

const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);
const int = (v: unknown, d: number, lo: number, hi: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const SKILL_RE = /^[\p{L}\p{N}._-]{1,40}$/u;
const skillsOf = (v: unknown) => (Array.isArray(v) ? v : String(v ?? '').split(/[,\s]+/)).map((s) => String(s).trim()).filter((s) => SKILL_RE.test(s)).slice(0, 10);

// Điều kiện SQL trên bảng classes (bí danh c): thầy/cô là chủ lớp hoặc cùng dạy lớp
const teaches = (tid: string) => sql()`(c.teacher_id = ${tid} or exists (select 1 from class_teachers ct where ct.class_id = c.id and ct.teacher_id = ${tid}))`;

export function teacherRoutes(r: Router) {
  // ── Tài khoản ───────────────────────────────────────────────
  r.post('/api/auth/register', async ({ req, body }) => {
    if (!(await rateLimit(`reg:${clientIp(req)}`, 10, 3600))) throw new HttpError(429, 'Thử quá nhiều lần, thầy/cô chờ một lát nhé.');
    if (!env.teacherInviteCode) throw new HttpError(403, 'Nhà trường chưa mở tự đăng kí. Thầy/cô vào app qua OPEN-EDU nhé.');
    if (str(body.invite_code) !== env.teacherInviteCode) throw new HttpError(403, 'Mã mời không đúng.');
    const email = str(body.email, 120).toLowerCase();
    const pw = String(body.password || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('Email chưa đúng.');
    if (pw.length < 8) throw bad('Mật khẩu cần ít nhất 8 kí tự.');
    const name = str(body.full_name, 80);
    if (!name) throw bad('Thầy/cô nhập họ tên nhé.');
    const db = sql();
    const [exists] = await db`select 1 from teachers where email = ${email}`;
    if (exists) throw bad('Email này đã có tài khoản.');
    const [t] = await db`insert into teachers (email, full_name, password_hash, school_name) values (${email}, ${name}, ${await hashPassword(pw)}, ${str(body.school_name, 120) || null}) returning id`;
    return { token: await issueToken({ k: 't', sub: t.id }) };
  });

  r.post('/api/auth/login', async ({ req, body }) => {
    const em = str(body.email, 120).toLowerCase();
    if ((await overLimit(`fail-login:${clientIp(req)}`, 30, 900)) || (await overLimit(`fail-login:${em}`, 8, 900))) {
      throw new HttpError(429, 'Đăng nhập sai quá nhiều lần. Thầy/cô chờ 15 phút rồi thử lại nhé.');
    }
    const [t] = await sql()`select id, password_hash from teachers where email = ${em}`;
    if (!t || !(await checkPassword(String(body.password || ''), t.password_hash))) {
      await rateLimit(`fail-login:${clientIp(req)}`, 1e9, 900);
      await rateLimit(`fail-login:${em}`, 1e9, 900);
      throw new HttpError(401, 'Email hoặc mật khẩu chưa đúng.');
    }
    return { token: await issueToken({ k: 't', sub: t.id }) };
  });

  r.get('/api/teacher/me', async ({ req }) => {
    const tid = await requireTeacher(req);
    const db = sql();
    const [me] = await db`select id, full_name, email, school_name, lti_iss is not null as via_lti from teachers where id = ${tid}`;
    if (!me) throw new HttpError(401, 'Tài khoản không còn.');
    const classes = await db`
      select c.id, c.name, c.grade, c.lti_iss is not null as from_lti, count(s.id)::int students
      from classes c left join students s on s.class_id = c.id where ${teaches(tid)} group by c.id order by c.created_at desc`;
    const sessions = await db`
      select s.id, s.title, s.subject, s.status, s.join_code, s.device_mode, s.created_at, s.class_id, c.name class_name,
             (s.teacher_id <> ${tid}) as shared,
             (select count(*)::int from stations st where st.session_id = s.id) stations,
             (select count(*)::int from tasks t join stations st on st.id = t.station_id where st.session_id = s.id) tasks,
             (select count(*)::int from submissions sb where sb.session_id = s.id and sb.status = 'pending') pending
      from sessions s left join classes c on c.id = s.class_id
      where s.teacher_id = ${tid} or exists (select 1 from session_collaborators sc where sc.session_id = s.id and sc.teacher_id = ${tid})
      order by s.created_at desc limit 100`;
    return { me, classes, sessions, ai: aiEnabled(), lti: registrations().length > 0 };
  });

  // ── Lớp & học sinh ──────────────────────────────────────────
  r.post('/api/teacher/classes', async ({ req, body }) => {
    const tid = await requireTeacher(req);
    const name = str(body.name, 60);
    if (!name) throw bad('Nhập tên lớp, ví dụ 5A2.');
    const [c] = await sql()`insert into classes (teacher_id, name, grade) values (${tid}, ${name}, ${int(body.grade, 5, 1, 12)}) returning id`;
    return c;
  });

  async function ownClass(tid: string, classId: string) {
    const [c] = await sql()`select c.* from classes c where c.id = ${classId} and ${teaches(tid)}`;
    if (!c) throw notFound('Không tìm thấy lớp.');
    return c;
  }

  r.get('/api/teacher/classes/:id', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    const c = await ownClass(tid, params.id);
    const students = await sql()`select id, display_name, gender, total_xp, lti_sub is not null as from_lti from students where class_id = ${c.id} order by display_name`;
    return { class: c, students };
  });

  // Dán danh sách: mỗi dòng "Họ tên, nam|nữ" (cột giới tính không bắt buộc). Dán từ Excel cũng được (cách nhau bằng Tab).
  r.post('/api/teacher/classes/:id/students', async ({ req, params, body }) => {
    const tid = await requireTeacher(req);
    const c = await ownClass(tid, params.id);
    const lines = String(body.text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 60);
    const db = sql();
    let added = 0;
    for (const line of lines) {
      const cols = line.split(/\t|,|;/).map((x) => x.trim()).filter(Boolean);
      // bỏ dòng tiêu đề (STT, Họ và tên, Giới tính…)
      if (cols.some((c) => /^(stt|tt|số tt|họ (và )?tên|ho (va )?ten|họ tên học sinh|giới tính|gioi tinh)$/i.test(c))) continue;
      // tên = cột đầu tiên có chữ cái (bỏ cột STT, mã HS dạng số); giới tính = cột ghi nam/nữ
      const isGender = (c: string) => /^(nam|nữ|nu|male|female|m|f)$/i.test(c);
      const nameCol = cols.find((c) => /^[\p{L}\s.'-]+$/u.test(c) && /\p{L}/u.test(c) && !isGender(c))   // chỉ có chữ: họ tên
        || cols.map((c) => c.replace(/^\d+[.)]?\s+/, '')).find((c) => /^[\p{L}\s.'-]+$/u.test(c) && !isGender(c))  // "4. Phạm Dung"
        || cols.find((c) => /\p{L}/u.test(c) && !isGender(c));
      if (!nameCol) continue;
      const name = nameCol.replace(/^\d+[.)]?\s+/, '').slice(0, 80);
      if (!name) continue;
      const gc = cols.find(isGender) || '';
      const g = /^(nữ|nu|female|f)$/i.test(gc) ? 'female' : /^(nam|male|m)$/i.test(gc) ? 'male' : 'other';
      await db`insert into students (class_id, display_name, gender) values (${c.id}, ${name}, ${g})`;
      added++;
    }
    return { added };
  });

  r.patch('/api/teacher/students/:id', async ({ req, params, body }) => {
    const tid = await requireTeacher(req);
    const db = sql();
    const [s] = await db`select s.id from students s join classes c on c.id = s.class_id where s.id = ${params.id} and ${teaches(tid)}`;
    if (!s) throw notFound();
    const gender = ['male', 'female', 'other'].includes(body.gender) ? body.gender : null;
    await db`update students set display_name = coalesce(${str(body.display_name, 80) || null}, display_name), gender = coalesce(${gender}, gender) where id = ${s.id}`;
    return { ok: true };
  });

  r.post('/api/teacher/classes/:id/sync', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    const c = await ownClass(tid, params.id);
    return syncRosterFromOpenEdu(c.id);
  });

  // Thông tin công khai cho trang đăng nhập
  r.get('/api/config', () => ({ openeduLoginUrl: env.openeduLoginUrl || null, selfRegister: !!env.teacherInviteCode }));

  r.del('/api/teacher/students/:id', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await sql()`delete from students s using classes c where c.id = s.class_id and s.id = ${params.id} and ${teaches(tid)}`;
    return { ok: true };
  });

  // ── Phiên học ──────────────────────────────────────────────
  r.post('/api/teacher/sessions', async ({ req, body }) => {
    const tid = await requireTeacher(req);
    const db = sql();
    const codes = await newJoinCodes();
    const classId = body.class_id ? (await ownClass(tid, String(body.class_id))).id : null;
    const [s] = await db`
      insert into sessions (teacher_id, class_id, title, subject, grade_level, join_code, observer_code)
      values (${tid}, ${classId}, ${str(body.title, 120) || 'Phiên học mới'}, ${str(body.subject, 60) || null}, ${int(body.grade_level, 5, 1, 12)}, ${codes.join}, ${codes.observer})
      returning id`;
    const defaults = [['Góc Khám phá', '🔍'], ['Góc Thực hành', '✋'], ['Góc Sáng tạo', '🎨'], ['Góc Trải nghiệm', '🌱']];
    for (let i = 0; i < defaults.length; i++) {
      await db`insert into stations (session_id, name, emoji, order_num) values (${s.id}, ${defaults[i][0]}, ${defaults[i][1]}, ${i + 1})`;
    }
    return s;
  });

  r.get('/api/teacher/sessions/:id', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    const [session] = await db`select s.*, (s.teacher_id = ${tid}) as is_owner from sessions s where id = ${params.id}`;
    const stations = await db`select * from stations where session_id = ${params.id} order by order_num`;
    const tasks = stations.length ? await db`select * from tasks where station_id in ${db(stations.map((s) => s.id))} order by order_num` : [];
    const [{ subs }] = await db`select count(*)::int subs from submissions where session_id = ${params.id}`;
    return {
      session, has_submissions: subs > 0,
      stations: stations.map((st) => ({ ...st, tasks: tasks.filter((t) => t.station_id === st.id) })),
    };
  });

  // Lưu toàn bộ phiên (thông tin + góc + nhiệm vụ). Góc/nhiệm vụ bị xoá khỏi danh sách sẽ bị xoá (kèm bài nộp).
  r.put('/api/teacher/sessions/:id', async ({ req, params, body }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const stationsIn: any[] = Array.isArray(body.stations) ? body.stations : [];
    if (stationsIn.length < 2 || stationsIn.length > 10) throw bad('Mỗi bài có từ 2 đến 10 góc.');
    const db = sql();
    const ids: { id: string; tasks: string[] }[] = [];   // mã vừa cấp, để trang soạn bài lưu tiếp mà không tạo trùng
    let classId: string | null = null;
    if (body.class_id) classId = (await ownClass(tid, String(body.class_id)).catch(async () => {
      const [c] = await db`select class_id id from sessions where id = ${params.id} and class_id = ${String(body.class_id)}`;
      if (!c) throw notFound('Không tìm thấy lớp.');
      return c;
    })).id;
    await db.begin(async (tx: any) => {
      ids.length = 0;
      await tx`
        update sessions set
          title = ${str(body.title, 120) || 'Phiên học'}, subject = ${str(body.subject, 60) || null},
          grade_level = ${int(body.grade_level, 5, 1, 12)}, class_id = ${classId},
          device_mode = ${body.device_mode === 'individual' ? 'individual' : 'shared'},
          rotation_mode = ${body.rotation_mode === 'fixed' ? 'fixed' : 'teacher_directed'},
          rotation_minutes = ${int(body.rotation_minutes, 10, 1, 90)},
          grouping_mode = ${['random', 'gender_balanced', 'manual'].includes(body.grouping_mode) ? body.grouping_mode : 'gender_balanced'},
          group_count = ${int(body.group_count, 4, 1, 12)}
        where id = ${params.id}`;
      const keepStations: string[] = [];
      for (let i = 0; i < stationsIn.length; i++) {
        const st = stationsIn[i];
        const vals = {
          name: str(st.name, 80) || `Góc ${i + 1}`, emoji: str(st.emoji, 8) || '📚', description: str(st.description, 1000) || null,
          order_num: i + 1, bot_persona: str(st.bot_persona, 30) || 'friendly', bot_custom_prompt: str(st.bot_custom_prompt, 1500) || null,
          bot_blocked_topics: str(st.bot_blocked_topics, 500) || null, bot_max_hints: int(st.bot_max_hints, 3, 0, 10),
          knowledge_text: str(st.knowledge_text, 20000) || null,
        };
        let sid: string;
        if (st.id && !isUuid(st.id)) st.id = null;
        const [ex] = st.id ? await tx`select id from stations where id = ${st.id} and session_id = ${params.id}` : [];
        if (ex) { await tx`update stations set ${tx(vals)} where id = ${ex.id}`; sid = ex.id; }
        else { const [n] = await tx`insert into stations ${tx({ ...vals, session_id: params.id })} returning id`; sid = n.id; }
        keepStations.push(sid);
        const keepTasks: string[] = [];
        const tasksIn: any[] = Array.isArray(st.tasks) ? st.tasks.slice(0, 12) : [];
        for (let j = 0; j < tasksIn.length; j++) {
          const t = tasksIn[j];
          const type = ['quiz', 'short_answer', 'practice', 'photo'].includes(t.type) ? t.type : 'quiz';
          const content = sanitizeContent(type, t.content || {});
          const tv = {
            title: str(t.title, 150) || `Nhiệm vụ ${j + 1}`, type, content: tx.json(content), points: int(t.points, 10, 0, 100),
            scoring_mode: ['individual', 'group_equal', 'group_leader_tag'].includes(t.scoring_mode) ? t.scoring_mode : 'individual',
            skills: skillsOf(t.skills), order_num: j + 1,
          };
          if (t.id && !isUuid(t.id)) t.id = null;
          const [tex] = t.id ? await tx`select t.id from tasks t where t.id = ${t.id} and t.station_id = ${sid}` : [];
          if (tex) { await tx`update tasks set ${tx(tv)} where id = ${tex.id}`; keepTasks.push(tex.id); }
          else { const [n] = await tx`insert into tasks ${tx({ ...tv, station_id: sid })} returning id`; keepTasks.push(n.id); }
        }
        await tx`delete from tasks where station_id = ${sid} ${keepTasks.length ? tx`and id not in ${tx(keepTasks)}` : tx``}`;
        ids.push({ id: sid, tasks: keepTasks });
      }
      await tx`delete from stations where session_id = ${params.id} and id not in ${tx(keepStations)}`;
    });
    return { ok: true, stations: ids };
  });

  r.post('/api/teacher/sessions/:id/duplicate', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    const [src] = await db`select title, class_id from sessions where id = ${params.id}`;
    const [mine] = src.class_id ? await db`select 1 from classes c where c.id = ${src.class_id} and ${teaches(tid)}` : [];
    return { id: await duplicateSession(params.id, tid, mine ? src.class_id : null, src.title + ' (bản sao)') };
  });

  r.del('/api/teacher/sessions/:id', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionOwner(tid, params.id);
    await sql()`delete from sessions where id = ${params.id}`;
    return { ok: true };
  });

  r.post('/api/teacher/sessions/:id/collaborators', async ({ req, params, body }) => {
    const tid = await requireTeacher(req);
    await requireSessionOwner(tid, params.id);
    const [t] = await sql()`select id from teachers where email = ${str(body.email, 120).toLowerCase()}`;
    if (!t) throw notFound('Chưa có thầy/cô nào dùng email này trong GócHọc AI.');
    await sql()`insert into session_collaborators (session_id, teacher_id, role) values (${params.id}, ${t.id}, ${body.role === 'assistant' ? 'assistant' : 'co_teacher'}) on conflict do nothing`;
    return { ok: true };
  });

  // ── AI hỗ trợ soạn ──────────────────────────────────────────
  r.post('/api/teacher/ai/quiz', async ({ req, body }) => {
    await requireTeacher(req);
    if (!aiEnabled()) throw new HttpError(400, 'Chưa bật AI (thiếu GEMINI_API_KEY).');
    const knowledge = str(body.knowledge, 8000);
    if (knowledge.length < 30) throw bad('Thầy/cô dán nội dung bài (ít nhất vài câu) vào ô Kiến thức của góc trước nhé.');
    const qs = await generateQuiz({ knowledge, subject: str(body.subject, 60), grade: int(body.grade, 5, 1, 12), count: int(body.count, 5, 1, 10) });
    if (!qs) throw new HttpError(502, 'AI chưa soạn được, thầy/cô thử lại sau ít phút.');
    return { questions: qs };
  });

  r.post('/api/teacher/sessions/:id/test-bot', async ({ req, params, body }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const ctx = await botContextFor(String(body.station_id), params.id);
    const history = (Array.isArray(body.history) ? body.history : []).slice(-10).map((h: any) => ({ role: h.role === 'bot' ? 'model' : 'user', text: str(h.content, 600) }));
    return botReply(ctx, history as any, str(body.message, 600), int(body.hint_no, 0, 0, 10));
  });

  // ── Phòng chờ, chia nhóm, chạy phiên ────────────────────────
  r.post('/api/teacher/sessions/:id/open', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    const [s] = await db`select status, join_code from sessions where id = ${params.id}`;
    if (s.status === 'ended') {
      // mở lại phiên đã kết thúc: cần mã mới nếu mã cũ đang bị phiên khác dùng
      const [clash] = await db`select 1 from sessions where join_code = ${s.join_code} and status <> 'ended' and id <> ${params.id}`;
      const codes = clash ? await newJoinCodes() : null;
      await db`update sessions set status = 'lobby', ended_at = null ${codes ? db`, join_code = ${codes.join}` : db``} where id = ${params.id}`;
    } else if (s.status === 'draft') await db`update sessions set status = 'lobby' where id = ${params.id}`;
    return { ok: true };
  });

  r.post('/api/teacher/sessions/:id/groups', async ({ req, params, body }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    const [s] = await db`select * from sessions where id = ${params.id}`;
    if (!s.class_id) throw bad('Bài chưa chọn lớp. Thầy/cô mở phần soạn bài để chọn lớp trước nhé.');
    if (s.status === 'running') throw bad('Đang học thì không chia lại cả lớp được (sẽ mất máy nhóm, chat). Thầy/cô chạm vào tên từng bạn để đổi nhóm nhé.');
    const students = await db`select id, gender from students where class_id = ${s.class_id}`;
    const exclude = new Set<string>(Array.isArray(body.absent) ? body.absent : []);
    const present = students.filter((x) => !exclude.has(x.id));
    const count = int(body.count ?? s.group_count, 4, 1, 12);
    const mode = body.mode === 'random' ? 'random' : 'gender_balanced';
    const [{ n }] = await db`select count(*)::int n from stations where session_id = ${params.id}`;
    const buckets = makeGroups(present as any[], Math.max(1, Math.min(count, present.length || 1)), mode);
    await db.begin(async (tx: any) => {
      await tx`delete from groups where session_id = ${params.id}`;
      for (let i = 0; i < buckets.length; i++) {
        const [g] = await tx`insert into groups (session_id, name, emoji, start_offset) values (${params.id}, ${'Nhóm ' + GROUP_NAMES[i % 12]}, ${GROUP_EMOJI[i % 12]}, ${n ? i % n : 0}) returning id`;
        for (let j = 0; j < buckets[i].length; j++) {
          await tx`insert into group_members (group_id, student_id, role) values (${g.id}, ${buckets[i][j].id}, ${j === 0 ? 'leader' : 'member'})`;
        }
      }
      await tx`update sessions set grouping_mode = ${mode}, group_count = ${count}, status = case when status = 'draft' then 'lobby' else status end where id = ${params.id}`;
    });
    return { ok: true, groups: buckets.length };
  });

  // Chia tay: [{id?, name, emoji, members:[{student_id, role}]}]
  r.put('/api/teacher/sessions/:id/groups', async ({ req, params, body }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    const list: any[] = Array.isArray(body.groups) ? body.groups.slice(0, 12) : [];
    const [s] = await db`select class_id from sessions where id = ${params.id}`;
    const valid = new Set((await db`select id from students where class_id = ${s.class_id}`).map((x) => x.id));
    const [{ n }] = await db`select count(*)::int n from stations where session_id = ${params.id}`;
    for (const g of list) if (g.id && !isUuid(g.id)) throw bad('Mã nhóm không hợp lệ.');
    await db.begin(async (tx: any) => {
      const keep: string[] = [];
      const seen = new Set<string>();   // 1 bạn chỉ ở 1 nhóm: lần xuất hiện đầu tiên được giữ
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        const vals = { name: str(g.name, 40) || `Nhóm ${i + 1}`, emoji: str(g.emoji, 8) || GROUP_EMOJI[i % 12], start_offset: n ? int(g.start_offset ?? i, i, 0, 50) % n : 0 };
        const [ex] = g.id ? await tx`select id from groups where id = ${g.id} and session_id = ${params.id}` : [];
        const gid = ex ? ex.id : (await tx`insert into groups ${tx({ ...vals, session_id: params.id })} returning id`)[0].id;
        if (ex) await tx`update groups set ${tx(vals)} where id = ${gid}`;
        keep.push(gid);
        await tx`delete from group_members where group_id = ${gid}`;
        for (const m of Array.isArray(g.members) ? g.members : []) {
          if (!valid.has(m.student_id) || seen.has(m.student_id)) continue;
          seen.add(m.student_id);
          await tx`delete from group_members gm using groups gg where gg.id = gm.group_id and gg.session_id = ${params.id} and gm.student_id = ${m.student_id}`;
          await tx`insert into group_members (group_id, student_id, role) values (${gid}, ${m.student_id}, ${['leader', 'secretary'].includes(m.role) ? m.role : 'member'})`;
        }
      }
      if (keep.length) await tx`delete from groups where session_id = ${params.id} and id not in ${tx(keep)}`;
      else await tx`delete from groups where session_id = ${params.id}`;
    });
    return { ok: true };
  });

  r.post('/api/teacher/sessions/:id/start', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    const [{ g }] = await db`select count(*)::int g from groups where session_id = ${params.id}`;
    if (!g) throw bad('Thầy/cô chia nhóm trước khi bắt đầu nhé.');
    const [{ n }] = await db`select count(*)::int n from stations where session_id = ${params.id}`;
    if (n < 2) throw bad('Bài cần ít nhất 2 góc.');
    await db`update sessions set status = 'running', current_round = 0, round_started_at = now(), started_at = coalesce(started_at, now()) where id = ${params.id}`;
    return { ok: true };
  });

  r.post('/api/teacher/sessions/:id/next-round', async ({ req, params, body }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    if (body.group_id) {
      const step = body.back ? -1 : 1;
      await db`update groups set extra_offset = greatest(-50, extra_offset + ${step}) where id = ${String(body.group_id)} and session_id = ${params.id}`;
    } else {
      const [s] = await db`select * from sessions where id = ${params.id}`;
      await db`update sessions set current_round = ${effectiveRound(s) + 1}, round_started_at = now() where id = ${params.id}`;
    }
    return { ok: true };
  });

  r.post('/api/teacher/sessions/:id/end', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    await db`update sessions set status = 'ended', ended_at = now() where id = ${params.id}`;
    await fillLinks(params.id);
    const ids = (await db`select student_id from lti_links where session_id = ${params.id}`).map((x) => x.student_id);
    await queueSessionScore(params.id, ids);
    const flush = await flushOutbox({ sessionId: params.id, budgetMs: 8000 });
    return { ok: true, lti: flush };
  });

  r.get('/api/teacher/sessions/:id/live', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    return liveView(params.id, true);
  });

  r.post('/api/teacher/sessions/:id/message', async ({ req, params, body }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const content = str(body.content, 500);
    if (!content) throw bad('Tin nhắn trống.');
    if (body.group_id) {
      const [g] = await sql()`select 1 from groups where id = ${String(body.group_id)} and session_id = ${params.id}`;
      if (!g) throw notFound('Không tìm thấy nhóm trong bài này.');
    }
    const [t] = await sql()`select full_name from teachers where id = ${tid}`;
    await sql()`insert into messages (session_id, group_id, from_teacher, sender_name, content) values (${params.id}, ${body.group_id || null}, true, ${t.full_name}, ${content})`;
    if (body.group_id) await sql()`update groups set help_requested_at = null where id = ${body.group_id}`;
    return { ok: true };
  });

  r.post('/api/teacher/groups/:id/:action', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    const db = sql();
    const [g] = await db`select session_id from groups where id = ${params.id}`;
    if (!g) throw notFound();
    await requireSessionTeacher(tid, g.session_id);
    if (params.action === 'clear-help') await db`update groups set help_requested_at = null where id = ${params.id}`;
    else if (params.action === 'reset-device') await db`update groups set device_token_ver = device_token_ver + 1, active_student_id = null where id = ${params.id}`;
    else throw notFound();
    return { ok: true };
  });

  // ── Chấm bài ────────────────────────────────────────────────
  // Ảnh không gửi kèm: cả lớp nộp ảnh thì một lượt trả lời sẽ vượt mức 4,5 MB của Vercel. Trang chấm tải từng ảnh khi cuộn tới.
  r.get('/api/teacher/sessions/:id/submissions', async ({ req, params, query }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    const pendingOnly = query.get('status') === 'pending';
    const rows = await db`
      select sb.id, sb.task_id, sb.group_id, sb.submitted_for, sb.answer - 'image' as answer, (sb.answer ? 'image') as has_image, sb.score, sb.max_score, sb.status, sb.ai_suggestion, sb.feedback, sb.created_at,
             t.title task_title, t.type, t.scoring_mode, t.content, st.name station_name, g.name group_name,
             (select display_name from students where id = sb.submitted_by) submitted_by_name,
             (select coalesce(json_agg(display_name order by display_name), '[]') from students where id = any(sb.submitted_for)) for_names
      from submissions sb join tasks t on t.id = sb.task_id join stations st on st.id = t.station_id left join groups g on g.id = sb.group_id
      where sb.session_id = ${params.id} ${pendingOnly ? db`and sb.status = 'pending'` : db`and t.type in ('short_answer','photo','practice')`}
      order by sb.created_at desc limit 200`;
    return { submissions: rows };
  });

  r.post('/api/teacher/submissions/:id/grade', async ({ req, params, body }) => {
    const tid = await requireTeacher(req);
    const db = sql();
    const [sb] = await db`select sb.*, t.points, t.scoring_mode, t.title, t.content, t.skills, t.type from submissions sb join tasks t on t.id = sb.task_id where sb.id = ${params.id}`;
    if (!sb) throw notFound();
    await requireSessionTeacher(tid, sb.session_id);
    if (body.score === null || body.score === undefined || body.score === '') throw bad('Thầy/cô nhập điểm trước khi chấm nhé.');
    const score = Math.max(0, Math.min(Number(sb.max_score), Number(body.score)));
    if (!Number.isFinite(score)) throw bad('Điểm chưa đúng.');
    await db`update submissions set score = ${score}, status = 'graded', feedback = ${str(body.feedback, 800) || null} where id = ${sb.id}`;
    // Chấm lại = ghi đè điểm của bài này (không giữ điểm cao nhất)
    await db`delete from score_entries where submission_id = ${sb.id}`;
    await applyScores({ id: sb.id, session_id: sb.session_id, task_id: sb.task_id, submitted_for: sb.submitted_for, score, max_score: Number(sb.max_score), source: sb.scoring_mode });
    await afterScoreChange(sb.session_id, sb.submitted_for, xapiForSubmission({
      sessionId: sb.session_id, submissionId: sb.id, task: { id: sb.task_id, title: sb.title, points: sb.points, scoring_mode: sb.scoring_mode, content: sb.content, skills: sb.skills },
      actorIds: sb.submitted_for, score,
    }));
    return { ok: true };
  });

  r.get('/api/teacher/sessions/:id/report', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    return reportFor(params.id);
  });

  // Thêm đề và bài làm để xuất Excel. Ảnh HS nộp không gửi kèm (nặng), chỉ xem trong app.
  r.get('/api/teacher/sessions/:id/report/details', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    const [rep, submissions, contents, [c]] = await Promise.all([
      reportFor(params.id),
      db`select id, task_id, submitted_for, answer - 'image' as answer, (answer ? 'image') as has_image, score, max_score, status, feedback, created_at from submissions where session_id = ${params.id} order by created_at, id`,
      db`select t.id, t.content from tasks t join stations st on st.id = t.station_id where st.session_id = ${params.id}`,
      db`select c.name from sessions s join classes c on c.id = s.class_id where s.id = ${params.id}`,
    ]);
    return {
      ...rep, session: { ...rep.session, class_name: c?.name || null }, submissions,
      tasks: rep.tasks.map((t: any) => ({ ...t, content: contents.find((x) => x.id === t.id)?.content || {} })),
    };
  });

  // Ảnh lấy từng bài một: gộp cả lớp vào một lượt sẽ vượt mức 4,5 MB mỗi lượt trả lời của Vercel
  r.get('/api/teacher/submissions/:id/image', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    if (!isUuid(params.id)) throw notFound();
    const [sb] = await sql()`select session_id, answer->>'image' as image from submissions where id = ${params.id}`;
    if (!sb) throw notFound();
    await requireSessionTeacher(tid, sb.session_id);
    return { image: sb.image || null };
  });

  // Toàn bộ tin nhắn của phiên để in PDF
  r.get('/api/teacher/sessions/:id/report/messages', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql(), MAX = 5000;
    const chats = await db`
      select c.role, c.content, c.created_at, c.group_id, st.name station_name, g.name group_name, s.display_name student_name
      from chat_messages c join stations st on st.id = c.station_id left join groups g on g.id = c.group_id left join students s on s.id = c.student_id
      where st.session_id = ${params.id} order by c.id limit ${MAX + 1}`;
    const messages = await db`
      select m.from_teacher, m.sender_name, m.content, m.created_at, m.group_id, g.name group_name
      from messages m left join groups g on g.id = m.group_id where m.session_id = ${params.id} order by m.id limit ${MAX + 1}`;
    return { chats: chats.slice(0, MAX), messages: messages.slice(0, MAX), truncated: chats.length > MAX || messages.length > MAX };
  });

  // ── Dọn dữ liệu cũ ──────────────────────────────────────────
  // Chỉ đụng tới phiên ĐÃ KẾT THÚC do chính thầy/cô tạo. Không động tới dữ liệu OPEN-EDU hay của thầy/cô khác.
  const schemaBytes = async () => Number((await sql()`select coalesce(sum(pg_total_relation_size(c.oid)), 0)::bigint n from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = current_schema() and c.relkind = 'r'`)[0].n);

  r.get('/api/teacher/storage', async ({ req }) => {
    const tid = await requireTeacher(req);
    const db = sql();
    const [{ n }] = await db`select pg_database_size(current_database())::bigint n`;
    const sessions = await db`
      select s.id, s.title, s.ended_at, c.name class_name, sb.submissions, sb.pending, sb.images, sb.image_bytes::float8 image_bytes, sb.old_images, sb.old_image_bytes::float8 old_image_bytes,
             (select count(*)::int from chat_messages m join stations st on st.id = m.station_id where st.session_id = s.id)
               + (select count(*)::int from messages m where m.session_id = s.id) messages,
             (select count(*)::int from lti_outbox o where o.session_id = s.id and o.sent_at is null and o.attempts < 8) unsent
      from sessions s left join classes c on c.id = s.class_id
      cross join lateral (
        select count(*)::int submissions, count(*) filter (where b.status = 'pending')::int pending,
               count(*) filter (where b.answer ? 'image')::int images, coalesce(sum(pg_column_size(b.answer)) filter (where b.answer ? 'image'), 0) image_bytes,
               count(*) filter (where b.answer ? 'image' and b.status = 'graded')::int old_images,
               coalesce(sum(pg_column_size(b.answer)) filter (where b.answer ? 'image' and b.status = 'graded'), 0) old_image_bytes
        from submissions b where b.session_id = s.id) sb
      where s.teacher_id = ${tid} and s.status = 'ended' order by s.ended_at nulls first`;
    return { database_bytes: Number(n), app_bytes: await schemaBytes(), sessions };
  });

  // mode 'media': xoá ảnh (bài đã chấm) + tin nhắn, giữ điểm và câu trả lời. mode 'all': xoá hẳn phiên.
  r.post('/api/teacher/storage/clean', async ({ req, body }) => {
    const tid = await requireTeacher(req);
    if (body.mode !== 'media' && body.mode !== 'all') throw bad('Chọn cách dọn dữ liệu.');
    const ids = [...new Set((Array.isArray(body.session_ids) ? body.session_ids : []).map(String).filter(isUuid))] as string[];
    if (!ids.length || ids.length > 200) throw bad('Chọn từ 1 đến 200 bài cần dọn.');
    const db = sql(), t0 = Date.now(), before = await schemaBytes();
    // 'read write': khi kho đầy, Supabase khoá ghi; dọn vẫn phải chạy được
    const done = await db.begin('read write', async (tx: any) => {
      const own = await tx`
        select s.id, exists (select 1 from lti_outbox o where o.session_id = s.id and o.sent_at is null and o.attempts < 8) unsent
        from sessions s where s.id in ${tx(ids)} and s.teacher_id = ${tid} and s.status = 'ended' for update of s`;
      if (own.length !== ids.length) throw bad('Có bài không còn, chưa kết thúc hoặc không phải của thầy/cô. Thầy/cô mở lại danh sách rồi chọn lại nhé.');
      const ok: string[] = own.filter((s: any) => body.mode === 'media' || !s.unsent).map((s: any) => s.id), skipped = own.length - ok.length;
      if (!ok.length) return { sessions: 0, skipped, images: 0, messages: 0 };
      if (body.mode === 'all') { await tx`delete from sessions where id in ${tx(ok)}`; return { sessions: ok.length, skipped, images: 0, messages: 0 }; }
      const im = await tx`update submissions set answer = (answer - 'image') || '{"image_deleted": true}'::jsonb where session_id in ${tx(ok)} and status = 'graded' and answer ? 'image'`;
      const ch = await tx`delete from chat_messages where station_id in (select id from stations where session_id in ${tx(ok)})`;
      const ms = await tx`delete from messages where session_id in ${tx(ok)}`;
      return { sessions: ok.length, skipped, images: im.count, messages: ch.count + ms.count };
    });
    // Postgres chỉ trả chỗ trống lại khi dồn bảng. Lệnh này khoá bảng vài giây nên bỏ qua nếu đang có lớp học ở bất kì đâu.
    let compacted = false;
    const [busy] = await db`select 1 from sessions where status = 'running' and started_at > now() - interval '12 hours' limit 1`;
    if (!busy && done.sessions) {
      try {
        for (const t of ['submissions', 'chat_messages', 'messages']) { if (Date.now() - t0 > 10_000) throw new Error('hết giờ'); await db.unsafe(`vacuum (full) ${t}`); }
        compacted = true;
      } catch (e: any) { console.warn('Chưa dồn được bảng (chỗ trống vẫn được dùng lại):', e?.message); }
    }
    return { ...done, compacted, freed_bytes: Math.max(0, before - await schemaBytes()) };
  });

  r.get('/api/teacher/sessions/:id/chats', async ({ req, params, query }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    const db = sql();
    const rows = await db`
      select c.id, c.role, c.content, c.created_at, st.name station_name, g.name group_name, s.display_name student_name
      from chat_messages c join stations st on st.id = c.station_id left join groups g on g.id = c.group_id left join students s on s.id = c.student_id
      where st.session_id = ${params.id} ${query.get('group_id') ? db`and c.group_id = ${query.get('group_id')}` : db``}
      order by c.id desc limit 300`;
    return { chats: rows.reverse() };
  });

  // ── LTI ─────────────────────────────────────────────────────
  r.post('/api/teacher/sessions/:id/lti/flush', async ({ req, params }) => {
    const tid = await requireTeacher(req);
    await requireSessionTeacher(tid, params.id);
    await fillLinks(params.id);
    const ids = (await sql()`select student_id from lti_links where session_id = ${params.id}`).map((x) => x.student_id);
    await queueSessionScore(params.id, ids);
    return flushOutbox({ sessionId: params.id, budgetMs: 8000 });
  });

  r.post('/api/teacher/deeplink', async ({ req, body }) => {
    const tid = await requireTeacher(req);
    const ids = (Array.isArray(body.session_ids) ? body.session_ids : []).map(String).slice(0, 50);
    return buildDeepLinkResponse(String(body.ticket || ''), tid, ids);
  });

  r.get('/api/teacher/lti-info', async ({ req }) => {
    await requireTeacher(req);
    let publicKey = '', jwk: unknown = null, error = '';
    try { const k = await toolKeys(); publicKey = k.pem; jwk = k.jwk; } catch (e: any) { error = e.message; }
    return {
      login_url: `${env.appUrl}/lti/login`, launch_url: `${env.appUrl}/lti/launch`, deep_link_url: `${env.appUrl}/lti/launch`,
      jwks_url: `${env.appUrl}/lti/jwks`, public_key: publicKey, jwk, error,
      platforms: registrations().map((r) => ({ issuer: r.issuer, client_id: r.clientId, deployments: r.deploymentIds })),
    };
  });
}

function sanitizeContent(type: string, c: any) {
  const s = (v: unknown, n = 500) => String(v ?? '').slice(0, n);
  if (type === 'quiz') {
    const qs = (Array.isArray(c.questions) ? c.questions : []).slice(0, 15).map((q: any) => {
      const all: string[] = (Array.isArray(q.options) ? q.options : []).map((o: unknown) => s(o, 200)), options = all.filter((o) => o.trim()).slice(0, 5);
      // Bỏ lựa chọn trống thì đáp án phải đi theo đúng lựa chọn của nó, không giữ số thứ tự cũ
      const chon = Math.max(0, Math.round(Number(q.answer) || 0));
      const answer = Math.min(all.slice(0, chon).filter((o) => o.trim()).length, Math.max(0, options.length - 1));
      return { q: s(q.q, 500), options, answer, hint: s(q.hint, 300), skills: skillsOf(q.skills) };
    }).filter((q: any) => q.q.trim() && q.options.length >= 2);
    return { questions: qs };
  }
  if (type === 'short_answer') return { prompt: s(c.prompt, 1000), rubric: s(c.rubric, 1000), sample: s(c.sample, 1500) };
  if (type === 'practice') return { prompt: s(c.prompt, 1000), steps: (Array.isArray(c.steps) ? c.steps : []).map((x: unknown) => s(x, 200)).filter((x: string) => x.trim()).slice(0, 12) };
  return { prompt: s(c.prompt, 1000) };
}

export async function botContextFor(stationId: string, sessionId: string): Promise<BotContext> {
  const db = sql();
  const [st] = await db`select st.*, s.title session_title, s.subject, s.grade_level from stations st join sessions s on s.id = st.session_id where st.id = ${stationId} and st.session_id = ${sessionId}`;
  if (!st) throw notFound('Không tìm thấy góc.');
  const tasks = await db`select title, type, content from tasks where station_id = ${stationId} order by order_num`;
  return {
    sessionTitle: st.session_title, subject: st.subject, grade: st.grade_level || 5,
    stationName: st.name, stationDesc: st.description, knowledge: st.knowledge_text,
    persona: st.bot_persona, customPrompt: st.bot_custom_prompt, blocked: st.bot_blocked_topics, maxHints: st.bot_max_hints ?? 3,
    tasks: tasks.map((t) => ({
      title: t.title, type: t.type,
      summary: t.type === 'quiz' ? (t.content.questions || []).map((q: any) => q.q).join(' | ').slice(0, 600) : String(t.content.prompt || (t.content.steps || []).join('; ')).slice(0, 400),
      hints: t.type === 'quiz' ? (t.content.questions || []).map((q: any) => q.hint).filter(Boolean) : [],
    })),
  };
}

// Bảng điều khiển trực tiếp (GV và GV dự giờ dùng chung)
export async function liveView(sessionId: string, full: boolean) {
  const db = sql();
  const [s] = await db`select s.*, c.name class_name from sessions s left join classes c on c.id = s.class_id where s.id = ${sessionId}`;
  if (!s) throw notFound();
  const round = effectiveRound(s);
  const stations = await db`select id, name, emoji, order_num from stations where session_id = ${sessionId} order by order_num`;
  const tasks = stations.length ? await db`select id, station_id, title, type, points, scoring_mode from tasks where station_id in ${db(stations.map((x) => x.id))} order by order_num` : [];
  const groups = await db`select * from groups where session_id = ${sessionId} order by created_at, start_offset, name, id`;
  const members = groups.length ? await db`
    select gm.group_id, gm.role, st.id, st.display_name, st.gender, st.lti_sub is not null as from_lti
    from group_members gm join students st on st.id = gm.student_id where gm.group_id in ${db(groups.map((g) => g.id))} order by st.display_name` : [];
  const entries = await db`select task_id, student_id, score, max_score, source from score_entries where session_id = ${sessionId}`;
  const subs = await db`select task_id, group_id, submitted_for from submissions where session_id = ${sessionId}`;
  const [{ pending }] = await db`select count(*)::int pending from submissions where session_id = ${sessionId} and status = 'pending'`;
  const roster = s.class_id ? await db`select id, display_name, gender from students where class_id = ${s.class_id} order by display_name` : [];
  const msgs = full ? await db`
    select m.id, m.group_id, m.from_teacher, m.sender_name, m.content, m.created_at, g.name group_name
    from messages m left join groups g on g.id = m.group_id where m.session_id = ${sessionId} order by m.id desc limit 40` : [];
  const outbox = full ? await db`
    select count(*) filter (where sent_at is not null)::int sent, count(*) filter (where sent_at is null)::int waiting,
           max(last_error) filter (where sent_at is null) last_error
    from lti_outbox where session_id = ${sessionId}` : [{}];
  const [{ linked }] = await db`select count(*)::int linked from lti_links where session_id = ${sessionId}`;

  return {
    session: {
      id: s.id, title: s.title, subject: s.subject, status: s.status, class_id: s.class_id, class_name: s.class_name,
      join_code: s.join_code, observer_code: full ? s.observer_code : undefined, device_mode: s.device_mode,
      rotation_mode: s.rotation_mode, rotation_minutes: s.rotation_minutes, round, ends_at: roundEndsAt(s), server_now: new Date().toISOString(),
      grouping_mode: s.grouping_mode, group_count: s.group_count,
    },
    stations: stations.map((st) => ({ ...st, tasks: tasks.filter((t) => t.station_id === st.id) })),
    groups: groups.map((g) => {
      const idx = s.status === 'running' ? stationIndexFor(round, g, stations.length) : null;
      const station = idx === null ? null : stations[idx];
      const mem = members.filter((m) => m.group_id === g.id);
      const stTasks = station ? tasks.filter((t) => t.station_id === station.id) : [];
      const done = stTasks.filter((t) => {
        const mine = subs.filter((x) => x.task_id === t.id && (x.group_id === g.id || mem.some((m) => x.submitted_for.includes(m.id))));
        if (t.scoring_mode !== 'individual') return mine.length > 0;
        return mem.length > 0 && mem.every((m) => mine.some((x) => x.submitted_for.includes(m.id)));
      }).length;
      return {
        id: g.id, name: g.name, emoji: g.emoji, start_offset: g.start_offset, extra_offset: g.extra_offset,
        station_id: station?.id ?? null, finished_all: s.status === 'running' && idx === null,
        active_student_id: g.active_student_id, help: !!g.help_requested_at, help_at: g.help_requested_at,
        progress: { done, total: stTasks.length },
        members: mem.map((m) => ({
          id: m.id, name: m.display_name, role: m.role, gender: m.gender, from_lti: m.from_lti,
          score: entries.filter((e) => e.student_id === m.id).reduce((a, e) => a + Number(e.score || 0), 0),
        })),
      };
    }),
    roster,
    pending_grading: pending,
    messages: msgs.reverse(),
    lti: { linked_students: linked, ...(outbox[0] || {}) },
  };
}

export async function reportFor(sessionId: string) {
  const db = sql();
  const [s] = await db`select id, title, subject, class_id, status, started_at, ended_at from sessions where id = ${sessionId}`;
  const tasks = await db`
    select t.id, t.title, t.points, t.scoring_mode, t.type, t.station_id, st.name station_name
    from tasks t join stations st on st.id = t.station_id where st.session_id = ${sessionId} order by st.order_num, t.order_num`;
  const students = s.class_id ? await db`
    select st.id, st.display_name, st.gender, (select g.name from group_members gm join groups g on g.id = gm.group_id where g.session_id = ${sessionId} and gm.student_id = st.id limit 1) group_name,
           (select gm.role from group_members gm join groups g on g.id = gm.group_id where g.session_id = ${sessionId} and gm.student_id = st.id limit 1) role,
           exists (select 1 from lti_links l where l.student_id = st.id and l.session_id = ${sessionId}) lti
    from students st where st.class_id = ${s.class_id} order by st.display_name` : [];
  const entries = await db`select task_id, student_id, submission_id, score, max_score, source from score_entries where session_id = ${sessionId}`;
  const chats = await db`select student_id, count(*)::int n from chat_messages c join stations st on st.id = c.station_id where st.session_id = ${sessionId} and c.role = 'student' group by student_id`;
  const [{ pending }] = await db`select count(*)::int pending from submissions where session_id = ${sessionId} and status = 'pending'`;
  const max = tasks.reduce((a, t) => a + t.points, 0);
  return {
    session: s, tasks, max, pending_grading: pending,
    students: students.map((st) => {
      const mine = entries.filter((e) => e.student_id === st.id);
      const by = (src: string) => mine.filter((e) => e.source === src).reduce((a, e) => a + Number(e.score || 0), 0);
      return {
        ...st,
        scores: Object.fromEntries(mine.map((e) => [e.task_id, { score: Number(e.score), source: e.source, submission_id: e.submission_id }])),
        total: mine.reduce((a, e) => a + Number(e.score || 0), 0),
        individual: by('individual'), group_equal: by('group_equal'), tagged: by('group_leader_tag'),
        chats: chats.find((c) => c.student_id === st.id)?.n || 0,
      };
    }),
  };
}
