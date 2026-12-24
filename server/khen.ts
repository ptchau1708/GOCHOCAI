// Huy hiệu của học sinh. Chỉ so với chính em (không xếp hạng); huy hiệu chưa có thì cho biết còn bao nhiêu nữa.
import { sql } from './db.js';

export interface HuyHieu { id: string; icon: string; name: string; how: string; now: number; need: number; unit: string }

export function tinhHuyHieu(x: { xp: number; sessions: number; tasks: number; full: number; leads: number; chats: number }): HuyHieu[] {
  return [
    { id: 'buoi-1', icon: '🌱', name: 'Buổi học đầu tiên', how: 'Có điểm ở 1 buổi học', now: x.sessions, need: 1, unit: 'buổi' },
    { id: 'ba-sao', icon: '🌟', name: 'Ba sao đầu tiên', how: 'Đạt điểm cao nhất ở 1 việc', now: x.full, need: 1, unit: 'việc' },
    { id: 'viec-10', icon: '🐝', name: 'Chăm chỉ', how: 'Làm xong 10 việc', now: x.tasks, need: 10, unit: 'việc' },
    { id: 'diem-100', icon: '⭐', name: '100 điểm', how: 'Tích đủ 100 điểm', now: x.xp, need: 100, unit: 'điểm' },
    { id: 'buoi-5', icon: '🧭', name: 'Nhà thám hiểm', how: 'Có điểm ở 5 buổi học', now: x.sessions, need: 5, unit: 'buổi' },
    { id: 'truong', icon: '👑', name: 'Người dẫn đường', how: 'Làm nhóm trưởng hoặc thư kí 1 lần', now: x.leads, need: 1, unit: 'lần' },
    { id: 'hoi-20', icon: '💬', name: 'Hay hỏi bài', how: 'Hỏi Cú 20 lần', now: x.chats, need: 20, unit: 'lần' },
    { id: 'diem-500', icon: '🏆', name: '500 điểm', how: 'Tích đủ 500 điểm', now: x.xp, need: 500, unit: 'điểm' },
  ];
}
export async function huyHieuCua(sid: string) {
  const [x] = await sql()`
    select s.total_xp xp, e.sessions, e.tasks, e.full_ "full",
           (select count(*)::int from group_members where student_id = s.id and role <> 'member') leads,
           (select count(*)::int from chat_messages where student_id = s.id and role = 'student') chats
    from students s, lateral (
      select count(distinct session_id)::int sessions, count(*) filter (where score > 0)::int tasks,
             count(*) filter (where max_score > 0 and score >= max_score)::int full_
      from score_entries where student_id = s.id) e
    where s.id = ${sid}`;
  return { ds: x ? tinhHuyHieu(x as any) : [], leads: x?.leads ?? 0, chats: x?.chats ?? 0 };
}
export const daDat = (ds: HuyHieu[]) => ds.filter((b) => b.now >= b.need);
