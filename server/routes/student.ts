import { sql } from '../db.js';
import { Router } from '../router.js';
import { bad, denied, HttpError, notFound } from '../http.js';
import { issueToken, readPrincipal, type Principal } from '../auth.js';
import { clientIp, effectiveRound, isUuid, overLimit, rateLimit, roundEndsAt, stationIndexFor } from '../domain.js';
import { botReply, gradeShortAnswer } from '../ai.js';
import { applyScores, afterScoreChange, gradePractice, gradeQuiz, xapiForSubmission } from '../scoring.js';
import { botContextFor, liveView } from './teacher.js';

const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);

// Ai đang thao tác: HS máy riêng, hoặc máy chung của nhóm (+ bạn đang được chọn ở Quick Switch trên chính máy đó)
async function actor(req: any) {
  const p = await readPrincipal(req);
  if (!p || (p.k !== 's' && p.k !== 'g')) throw new HttpError(401, 'Em vào lại lớp bằng mã phiên nhé.');
  const db = sql();
  const [s] = await db`select * from sessions where id = ${p.ses}`;
  if (!s) throw new HttpError(401, 'Phiên học không còn.');
  let group: any = null;
  let studentId: string | null = null;
  if (p.k === 'g') {
    [group] = await db`select * from groups where id = ${p.grp} and session_id = ${s.id}`;
    if (!group || group.device_token_ver !== p.v) throw new HttpError(401, 'Thầy/cô đã đặt lại máy của nhóm. Em vào lại bằng mã phiên nhé.');
  } else {
    studentId = p.sub;
    [group] = await db`select g.* from groups g join group_members gm on gm.group_id = g.id where g.session_id = ${s.id} and gm.student_id = ${p.sub}`;
  }
  const members = group ? await db`
    select st.id, st.display_name, st.total_xp, gm.role from group_members gm join students st on st.id = gm.student_id
    where gm.group_id = ${group.id} order by st.display_name` : [];
  if (p.k === 'g') {
    studentId = members.some((m: any) => m.id === p.act) ? p.act! : null;
  }
  if (p.k === 's') {
    const [me] = await db`select id, display_name, total_xp from students where id = ${p.sub}`;
    if (!me) throw new HttpError(401, 'Tài khoản HS không còn.');
  }
  return { p: p as Principal & { ses: string }, session: s, group, members, studentId };
}

export function studentRoutes(r: Router) {
  // ── Vào lớp bằng mã 4 số ───────────────────────────────────
  // Chống dò mã: chỉ đếm lần nhập SAI theo địa chỉ mạng (cả trường dùng chung 1 wifi vẫn vào bình thường)
  const guard = async (req: any, kind: string, max: number) => {
    if (await overLimit(`fail-${kind}:${clientIp(req)}`, max, 600)) throw new HttpError(429, 'Nhập sai quá nhiều lần. Em chờ 10 phút rồi thử lại nhé.');
  };
  const failed = (req: any, kind: string) => rateLimit(`fail-${kind}:${clientIp(req)}`, 1e9, 600);

  r.post('/api/join', async ({ req, body }) => {
    await guard(req, 'join', 40);
    const code = str(body.code, 4);
    if (!/^\d{4}$/.test(code)) throw bad('Mã phiên gồm 4 chữ số.');
    const db = sql();
    const [s] = await db`select id, title, status, device_mode, class_id from sessions where join_code = ${code} and status in ('lobby','running') order by created_at desc limit 1`;
    if (!s) await failed(req, 'join');
    if (!s) throw notFound('Không tìm thấy phiên đang mở với mã này. Em hỏi lại thầy/cô nhé.');
    const groups = await db`select id, name, emoji from groups where session_id = ${s.id} order by created_at`;
    const members = groups.length ? await db`
      select gm.group_id, st.id, st.display_name from group_members gm join students st on st.id = gm.student_id
      where gm.group_id in ${db(groups.map((g) => g.id))} order by st.display_name` : [];
    return {
      session: { id: s.id, title: s.title, status: s.status, device_mode: s.device_mode },
      groups: groups.map((g) => ({ ...g, members: members.filter((m) => m.group_id === g.id).map((m) => ({ id: m.id, name: m.display_name })) })),
    };
  });

  r.post('/api/join/enter', async ({ req, body }) => {
    const code = str(body.code, 4);
    const db = sql();
    const [s] = await db`select id, device_mode from sessions where join_code = ${code} and status in ('lobby','running') order by created_at desc limit 1`;
    if (!s) throw notFound('Phiên đã đóng.');
    if (s.device_mode === 'shared') {
      const [g] = await db`select id, device_token_ver from groups where id = ${str(body.group_id, 40)} and session_id = ${s.id}`;
      if (!g) throw notFound('Không tìm thấy nhóm.');
      let first: string | null = null;
      if (body.student_id) {
        const [m] = await db`select student_id from group_members where group_id = ${g.id} and student_id = ${str(body.student_id, 40)}`;
        first = m?.student_id ?? null;
      }
      if (first) {
        await db`update groups set active_student_id = ${first} where id = ${g.id}`;
        await db`insert into switch_log (group_id, student_id, device_id) values (${g.id}, ${first}, ${str(body.device_id, 64)})`;
      }
      return { token: await issueToken({ k: 'g', grp: g.id, ses: s.id, v: g.device_token_ver, ...(first ? { act: first } : {}) }, 6) };
    }
    const [m] = await db`
      select gm.student_id from group_members gm join groups g on g.id = gm.group_id
      where g.session_id = ${s.id} and gm.student_id = ${str(body.student_id, 40)}`;
    if (!m) throw notFound('Không tìm thấy tên em trong phiên này.');
    return { token: await issueToken({ k: 's', sub: m.student_id, ses: s.id }, 6) };
  });

  // ── Trạng thái màn hình HS (gọi mỗi vài giây) ──────────────
  r.get('/api/me/state', async ({ req, query }) => {
    const a = await actor(req);
    const db = sql();
    const s = a.session;
    const round = effectiveRound(s);
    const stations = await db`select id, name, emoji, description, order_num from stations where session_id = ${s.id} order by order_num`;
    const idx = s.status === 'running' && a.group ? stationIndexFor(round, a.group, stations.length) : null;
    const station = idx === null ? null : stations[idx];
    const tasks = station ? await db`select id, title, type, content, points, scoring_mode, order_num from tasks where station_id = ${station.id} order by order_num` : [];
    const memberIds = a.members.map((m: any) => m.id);
    const ids = memberIds.length ? memberIds : a.studentId ? [a.studentId] : [];
    const entries = tasks.length && ids.length ? await db`
      select task_id, student_id, score, max_score, source from score_entries
      where session_id = ${s.id} and task_id in ${db(tasks.map((t) => t.id))} and student_id in ${db(ids)}` : [];
    const subs = tasks.length && a.group ? await db`
      select id, task_id, submitted_for, status, score, feedback, created_at from submissions
      where session_id = ${s.id} and group_id = ${a.group.id} and task_id in ${db(tasks.map((t) => t.id))} order by created_at desc` : [];
    const since = Number(query.get('since_msg') || 0);
    const messages = await db`
      select id, from_teacher, sender_name, content, created_at from messages
      where session_id = ${s.id} and (group_id is null ${a.group ? db`or group_id = ${a.group.id}` : db``}) and id > ${since}
      order by id desc limit 20`;
    const me = a.studentId ? (await db`select id, display_name, total_xp from students where id = ${a.studentId}`)[0] : null;
    const myRole = a.members.find((m: any) => m.id === a.studentId)?.role || 'member';
    return {
      session: {
        id: s.id, title: s.title, status: s.status, device_mode: s.device_mode, rotation_mode: s.rotation_mode,
        round, ends_at: roundEndsAt(s), server_now: new Date().toISOString(), station_count: stations.length,
      },
      kind: a.p.k,
      me: me ? { id: me.id, name: me.display_name, xp: me.total_xp, role: myRole } : null,
      group: a.group ? {
        id: a.group.id, name: a.group.name, emoji: a.group.emoji, active_student_id: a.studentId, help: !!a.group.help_requested_at,
        has_leader: a.members.some((m: any) => m.role !== 'member'),
        members: a.members.map((m: any) => ({ id: m.id, name: m.display_name, role: m.role, xp: m.total_xp })),
      } : null,
      station: station ? { ...station, index: idx! + 1, nth: Math.max(0, round + a.group!.extra_offset) + 1 } : null,
      finished_all: s.status === 'running' && !!a.group && idx === null,
      tasks: tasks.map((t) => ({
        id: t.id, title: t.title, type: t.type, points: t.points, scoring_mode: t.scoring_mode,
        content: publicContent(t.type, t.content),
        results: Object.fromEntries(entries.filter((e) => e.task_id === t.id).map((e) => [e.student_id, { score: Number(e.score), max: Number(e.max_score), source: e.source }])),
        submissions: subs.filter((x) => x.task_id === t.id).slice(0, 40).map((x) => ({ id: x.id, for: x.submitted_for, status: x.status, score: x.score === null ? null : Number(x.score), feedback: x.feedback })),
      })),
      messages: messages.reverse(),
    };
  });

  r.post('/api/me/switch', async ({ req, body }) => {
    const a = await actor(req);
    if (a.p.k !== 'g') throw bad('Chỉ máy dùng chung mới chuyển người.');
    const sid = str(body.student_id, 40);
    if (!a.members.some((m: any) => m.id === sid)) throw bad('Bạn này không ở trong nhóm.');
    const db = sql();
    await db`update groups set active_student_id = ${sid} where id = ${a.group.id}`;
    await db`insert into switch_log (group_id, student_id, device_id) values (${a.group.id}, ${sid}, ${str(body.device_id, 64)})`;
    // Mã mới gắn với bạn vừa chọn; máy khác của nhóm không bị đổi theo
    return { ok: true, token: await issueToken({ k: 'g', grp: a.group.id, ses: a.session.id, v: a.group.device_token_ver, act: sid }, 6) };
  });

  // ── Nộp bài theo 3 cách chấm ───────────────────────────────
  r.post('/api/me/submit', async ({ req, body }) => {
    const a = await actor(req);
    const db = sql();
    const clientId = str(body.client_id, 64) || null;
    // Chỉ nộp khi đang học. Bài nộp từ hàng đợi mất mạng (có client_id) được nhận thêm 15 phút sau khi kết thúc.
    const s0 = a.session;
    const graceOk = s0.status === 'ended' && clientId && s0.ended_at && Date.now() - new Date(s0.ended_at).getTime() < 15 * 60_000;
    if (s0.status !== 'running' && !graceOk) throw bad(s0.status === 'ended' ? 'Phiên đã kết thúc.' : 'Thầy/cô chưa bắt đầu phiên học.');
    if (clientId) {
      const [dup] = await db`select id, score, status from submissions where session_id = ${a.session.id} and client_id = ${clientId}`;
      if (dup) return { ok: true, duplicate: true, submission_id: dup.id, score: dup.score, status: dup.status };
    }
    if (!isUuid(body.task_id)) throw notFound('Không tìm thấy nhiệm vụ.');
    const [task] = await db`
      select t.*, st.session_id from tasks t join stations st on st.id = t.station_id
      where t.id = ${body.task_id} and st.session_id = ${a.session.id}`;
    if (!task) throw notFound('Không tìm thấy nhiệm vụ.');
    if (!a.group) throw bad('Em chưa có nhóm. Em chờ thầy/cô xếp nhóm nhé.');
    const memberIds: string[] = a.members.map((m: any) => m.id);
    // Máy chung: bài ghi rõ ai làm lúc bấm Nộp, để bài gửi lại sau khi mất mạng không tính cho bạn cầm máy sau đó
    let actorId = a.studentId;
    if (a.p.k === 'g' && body.student_id) {
      actorId = String(body.student_id);
      if (!memberIds.includes(actorId)) throw bad('Bạn làm bài này không còn ở trong nhóm. Em báo thầy/cô nhé.');
    }

    let submittedFor: string[];
    if (task.scoring_mode === 'individual') {
      if (!actorId) throw bad('Bấm tên em ở thanh trên cùng trước khi làm bài nhé.');
      submittedFor = [actorId];
    } else if (task.scoring_mode === 'group_equal') {
      submittedFor = memberIds;
    } else {
      const hasLeader = a.members.some((m: any) => m.role !== 'member');
      const role = a.members.find((m: any) => m.id === actorId)?.role;
      if (hasLeader && role !== 'leader' && role !== 'secretary') throw denied('Nhiệm vụ này nhóm trưởng (hoặc thư kí) nộp và chọn bạn đã làm. Hãy chuyển sang tên nhóm trưởng nhé.');
      const tagged = (Array.isArray(body.tagged_ids) ? body.tagged_ids : []).map(String).filter((x: string) => memberIds.includes(x));
      if (!tagged.length) throw bad('Chọn ít nhất 1 bạn đã làm bài.');
      submittedFor = [...new Set<string>(tagged)];
    }

    const points = Number(task.points);
    let score: number | null = null, status: 'graded' | 'pending' = 'graded', result: any = {}, aiSuggestion: any = null, feedback: string | null = null;
    let answer: any;
    if (task.type === 'quiz') {
      answer = { choices: (Array.isArray(body.answer?.choices) ? body.answer.choices : []).slice(0, 15).map((x: unknown) => (x === null || x === '' ? null : Number(x))) };
      const g = gradeQuiz(task.content, answer.choices, points);
      score = g.score; result = g;
    } else if (task.type === 'practice') {
      answer = { checked: (Array.isArray(body.answer?.checked) ? body.answer.checked : []).slice(0, 12).map(Boolean), note: str(body.answer?.note, 1000) };
      const g = gradePractice(task.content, answer.checked, points);
      score = g.score; result = g;
    } else if (task.type === 'short_answer') {
      const text = str(body.answer?.text, 3000);
      if (text.length < 2) throw bad('Em viết câu trả lời trước khi nộp nhé.');
      answer = { text };
      status = 'pending';
      aiSuggestion = await gradeShortAnswer({ prompt: task.content.prompt || task.title, rubric: task.content.rubric, sample: task.content.sample, points, grade: a.session.grade_level || 5 }, text);
      if (aiSuggestion) feedback = aiSuggestion.feedback;
      result = { pending: true, feedback };
    } else {
      const img = String(body.answer?.image || '');
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(img) || img.length > 900_000) throw bad('Ảnh chưa hợp lệ hoặc quá lớn.');
      answer = { image: img, note: str(body.answer?.note, 500) };
      status = 'pending';
      result = { pending: true };
    }

    const [sub] = await db`
      insert into submissions (task_id, session_id, group_id, submitted_by, submitted_for, answer, score, max_score, status, ai_suggestion, feedback, client_id)
      values (${task.id}, ${a.session.id}, ${a.group.id}, ${actorId}, ${submittedFor}::uuid[], ${db.json(answer)}, ${score}, ${points}, ${status}, ${aiSuggestion ? db.json(aiSuggestion) : null}, ${feedback}, ${clientId})
      returning id`;
    if (status === 'graded') {
      await applyScores({ id: sub.id, session_id: a.session.id, task_id: task.id, submitted_for: submittedFor, score, max_score: points, source: task.scoring_mode });
    }
    await afterScoreChange(a.session.id, submittedFor, status === 'graded' ? xapiForSubmission({
      sessionId: a.session.id, submissionId: sub.id, task, actorIds: submittedFor, score,
      quizDetail: task.type === 'quiz' ? result.detail : undefined,
    }) : []);
    return { ok: true, submission_id: sub.id, score, max: points, status, result };
  });

  // ── Chat với bot của góc ───────────────────────────────────
  r.get('/api/me/chat', async ({ req, query }) => {
    const a = await actor(req);
    const stationId = str(query.get('station_id'), 40);
    if (!a.group) return { chats: [] };
    const db = sql();
    const rows = await db`
      select id, role, content, student_id, created_at from chat_messages
      where group_id = ${a.group.id} and station_id = ${stationId} ${a.studentId ? db`and student_id = ${a.studentId}` : db`and false`}
      order by id desc limit 30`;
    return { chats: rows.reverse() };
  });

  r.post('/api/me/chat', async ({ req, body }) => {
    const a = await actor(req);
    if (!a.group) throw bad('Em chưa có nhóm.');
    if (!a.studentId) throw bad('Bấm tên em ở thanh trên cùng trước khi hỏi bot nhé.');
    const message = str(body.message, 500);
    if (!message) throw bad('Tin nhắn trống.');
    const db = sql();
    // chặn spam: tối đa 8 tin/phút mỗi em
    const key = `chat:${a.studentId}`;
    const [rl] = await db`
      insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
      on conflict (key) do update set
        count = case when rate_limits.window_start < now() - interval '1 minute' then 1 else rate_limits.count + 1 end,
        window_start = case when rate_limits.window_start < now() - interval '1 minute' then now() else rate_limits.window_start end
      returning count`;
    if (rl.count > 8) throw new HttpError(429, 'Em hỏi nhanh quá rồi, nghỉ một chút rồi hỏi tiếp nhé 🐢');
    const stationId = str(body.station_id, 40);
    const ctx = await botContextFor(stationId, a.session.id);
    const hist = await db`
      select role, content from chat_messages where group_id = ${a.group.id} and station_id = ${stationId} and student_id = ${a.studentId}
      order by id desc limit 10`;
    const [{ hints }] = await db`
      select count(*)::int hints from chat_messages where group_id = ${a.group.id} and station_id = ${stationId} and student_id = ${a.studentId} and role = 'bot' and content like '💡%'`;
    await db`insert into chat_messages (station_id, group_id, student_id, role, content) values (${stationId}, ${a.group.id}, ${a.studentId}, 'student', ${message})`;
    const reply = await botReply(ctx, hist.reverse().map((h) => ({ role: h.role === 'bot' ? 'model' : 'user', text: h.content })) as any, message, hints);
    await db`insert into chat_messages (station_id, group_id, student_id, role, content) values (${stationId}, ${a.group.id}, ${a.studentId}, 'bot', ${reply.text})`;
    return reply;
  });

  // ── Nhắn thầy/cô, xin trợ giúp ─────────────────────────────
  r.post('/api/me/message', async ({ req, body }) => {
    const a = await actor(req);
    if (!a.group) throw bad('Em chưa có nhóm.');
    const content = str(body.content, 300);
    if (!content) throw bad('Tin nhắn trống.');
    const db = sql();
    const name = a.members.find((m: any) => m.id === a.studentId)?.display_name || a.group.name;
    await db`insert into messages (session_id, group_id, from_teacher, sender_name, content) values (${a.session.id}, ${a.group.id}, false, ${name}, ${content})`;
    await db`update groups set help_requested_at = now() where id = ${a.group.id}`;
    return { ok: true };
  });

  r.post('/api/me/help', async ({ req }) => {
    const a = await actor(req);
    if (!a.group) throw bad('Em chưa có nhóm.');
    await sql()`update groups set help_requested_at = now() where id = ${a.group.id}`;
    return { ok: true };
  });

  // ── Hồ sơ HS ───────────────────────────────────────────────
  r.get('/api/me/profile', async ({ req, query }) => {
    const a = await actor(req);
    const sid = query.get('student_id') && a.members.some((m: any) => m.id === query.get('student_id')) ? query.get('student_id')! : a.studentId;
    if (!sid) throw bad('Chọn tên em trước nhé.');
    const db = sql();
    const [st] = await db`select id, display_name, total_xp from students where id = ${sid}`;
    const sessions = await db`
      select s.id, s.title, s.subject, s.created_at,
             coalesce(sum(e.score), 0)::numeric got,
             (select coalesce(sum(t.points), 0) from tasks t join stations x on x.id = t.station_id where x.session_id = s.id)::numeric max,
             sum(case when e.source = 'individual' then e.score else 0 end)::numeric individual,
             sum(case when e.source = 'group_equal' then e.score else 0 end)::numeric group_equal,
             sum(case when e.source = 'group_leader_tag' then e.score else 0 end)::numeric tagged
      from score_entries e join sessions s on s.id = e.session_id where e.student_id = ${sid}
      group by s.id order by s.created_at desc limit 20`;
    const [{ chats }] = await db`select count(*)::int chats from chat_messages where student_id = ${sid} and role = 'student'`;
    const [{ leads }] = await db`select count(*)::int leads from group_members where student_id = ${sid} and role <> 'member'`;
    const badges: { icon: string; name: string }[] = [];
    if (sessions.length >= 1) badges.push({ icon: '🌱', name: 'Lần đầu khám phá' });
    if (sessions.length >= 5) badges.push({ icon: '🧭', name: 'Nhà thám hiểm 5 phiên' });
    if (st.total_xp >= 100) badges.push({ icon: '⭐', name: '100 XP' });
    if (st.total_xp >= 500) badges.push({ icon: '🏆', name: '500 XP' });
    if (leads >= 1) badges.push({ icon: '👑', name: 'Từng làm nhóm trưởng' });
    if (chats >= 20) badges.push({ icon: '💬', name: 'Hay hỏi bài' });
    return { student: st, sessions, chats, leads, badges };
  });

  // ── GV dự giờ ──────────────────────────────────────────────
  r.post('/api/observe', async ({ req, body }) => {
    await guard(req, 'observe', 15);
    const code = str(body.code, 6);
    if (!/^\d{6}$/.test(code)) throw bad('Mã dự giờ gồm 6 chữ số.');
    const [s] = await sql()`select id from sessions where observer_code = ${code} and status in ('lobby','running') order by created_at desc limit 1`;
    if (!s) await failed(req, 'observe');
    if (!s) throw notFound('Không có phiên đang mở với mã dự giờ này.');
    return { token: await issueToken({ k: 'o', ses: s.id }, 4) };
  });
  r.get('/api/observe/live', async ({ req }) => {
    const p = await readPrincipal(req);
    if (!p || p.k !== 'o') throw new HttpError(401, 'Mã dự giờ đã hết hạn.');
    return liveView(p.ses, false);
  });
}

// Nội dung gửi cho HS: bỏ đáp án, gợi ý (gợi ý do bot đưa dần), đáp án mẫu, tiêu chí chấm
function publicContent(type: string, c: any) {
  if (type === 'quiz') return { questions: (c.questions || []).map((q: any) => ({ q: q.q, options: q.options })) };
  if (type === 'short_answer') return { prompt: c.prompt };
  if (type === 'practice') return { prompt: c.prompt, steps: c.steps || [] };
  return { prompt: c.prompt };
}
