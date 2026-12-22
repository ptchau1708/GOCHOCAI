import { sql } from './db.js';
import { env } from './env.js';
import { fillLinks, flushOutbox, queueSessionScore, queueXapi, type XapiItem } from './lti/services.js';

export type ScoringMode = 'individual' | 'group_equal' | 'group_leader_tag';

// Chấm trắc nghiệm: điểm = điểm nhiệm vụ × số câu đúng / tổng câu
export function gradeQuiz(content: any, answers: unknown, points: number) {
  const qs: any[] = content?.questions || [];
  const arr = Array.isArray(answers) ? answers : [];
  // Câu bỏ trống là null: phải loại trước, vì Number(null) = 0 sẽ trùng đáp án A
  const detail = qs.map((q, i) => ({ correct: Number.isInteger(arr[i]) && arr[i] === Number(q.answer), chosen: arr[i] ?? null }));
  const correct = detail.filter((d) => d.correct).length;
  const score = qs.length ? Math.round((points * correct / qs.length) * 100) / 100 : 0;
  return { score, correct, total: qs.length, detail };
}

export function gradePractice(content: any, checked: unknown, points: number) {
  const steps: string[] = content?.steps || [];
  const arr = Array.isArray(checked) ? checked.map(Boolean) : [];
  const done = steps.filter((_, i) => arr[i]).length;
  return { score: steps.length ? Math.round((points * done / steps.length) * 100) / 100 : points, done, total: steps.length };
}

// Ghi điểm cho từng HS trong submitted_for (giữ điểm CAO NHẤT), cộng XP phần tăng thêm
export async function applyScores(sub: { id: string; session_id: string; task_id: string; submitted_for: string[]; score: number | null; max_score: number; source: ScoringMode }) {
  if (sub.score === null) return;
  const db = sql();
  for (const sid of sub.submitted_for) {
    // chỉ ghi khi điểm mới cao hơn (hoặc chưa có)
    await db`
      insert into score_entries (session_id, task_id, student_id, submission_id, score, max_score, source)
      values (${sub.session_id}, ${sub.task_id}, ${sid}, ${sub.id}, ${sub.score}, ${sub.max_score}, ${sub.source})
      on conflict (session_id, task_id, student_id) do update
        set submission_id = excluded.submission_id, score = excluded.score, max_score = excluded.max_score, source = excluded.source, updated_at = now()
        where score_entries.score is null or score_entries.score < excluded.score`;
  }
  await recomputeXp(sub.submitted_for);
}

// XP = tổng điểm tốt nhất của em ở mọi phiên (tính lại, không cộng dồn → chấm lại không làm XP sai)
export async function recomputeXp(studentIds: string[]) {
  if (!studentIds.length) return;
  const db = sql();
  await db`
    update students s set total_xp = coalesce((select round(sum(e.score))::int from score_entries e where e.student_id = s.id), 0)
    where s.id in ${db(studentIds)}`;
}

// Sau khi điểm thay đổi: xếp hàng gửi về nền tảng LTI rồi thử gửi ngay (giới hạn thời gian)
export async function afterScoreChange(sessionId: string, studentIds: string[], xapi: XapiItem[] = []) {
  if (!env.ltiConfig) return;
  try {
    await fillLinks(sessionId);
    await queueXapi(xapi);
    await queueSessionScore(sessionId, studentIds);
    await flushOutbox({ sessionId, budgetMs: 4000 });
  } catch (e) {
    console.warn('Gửi về nền tảng LTI lỗi (sẽ gửi lại sau):', e);
  }
}

export function xapiForSubmission(o: {
  sessionId: string; submissionId: string; task: any; actorIds: string[]; score: number | null; quizDetail?: { correct: boolean; chosen: unknown }[];
}): XapiItem[] {
  const base = `${env.appUrl}/xapi/phien/${o.sessionId}/nhiem-vu/${o.task.id}`;
  const items: XapiItem[] = [];
  for (const sid of o.actorIds) {
    if (o.quizDetail && o.task.scoring_mode === 'individual') {
      (o.task.content?.questions || []).forEach((q: any, i: number) => {
        const skills = [...(q.skills || []), ...(o.task.skills || [])].filter(Boolean);
        items.push({
          studentId: sid, sessionId: o.sessionId, key: `${o.submissionId}:${sid}:q${i}`, verb: 'answered',
          objectId: `${base}/cau/${i + 1}`, name: q.q, skills: [...new Set(skills)].slice(0, 10),
          result: { success: !!o.quizDetail![i]?.correct, response: String(o.quizDetail![i]?.chosen ?? '') },
        });
      });
    }
    if (o.score !== null) {
      items.push({
        studentId: sid, sessionId: o.sessionId, key: `${o.submissionId}:${sid}:done:${o.score}`, verb: 'completed',
        objectId: base, name: o.task.title, skills: o.task.skills || [],
        result: { score: { raw: o.score, max: o.task.points, min: 0 }, completion: true },
      });
    }
  }
  return items;
}
