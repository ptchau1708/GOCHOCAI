import { sql } from './db.js';
import { randomDigits } from './auth.js';

export const GROUP_EMOJI = ['🐯', '🐘', '🦊', '🐼', '🦁', '🐬', '🦉', '🐢', '🦒', '🐨', '🦜', '🐧'];
export const GROUP_NAMES = ['Hổ', 'Voi', 'Cáo', 'Gấu trúc', 'Sư tử', 'Cá heo', 'Cú mèo', 'Rùa', 'Hươu cao cổ', 'Gấu túi', 'Vẹt', 'Chim cánh cụt'];

// Vòng hiện tại: chế độ "cố định" tự tăng theo đồng hồ máy chủ, không cần tác vụ nền.
export function effectiveRound(s: any) {
  if (s.status !== 'running' || s.rotation_mode !== 'fixed' || !s.round_started_at) return s.current_round;
  const elapsed = (Date.now() - new Date(s.round_started_at).getTime()) / 1000;
  return s.current_round + Math.max(0, Math.floor(elapsed / (s.rotation_minutes * 60)));
}

export function roundEndsAt(s: any) {
  if (s.status !== 'running' || !s.round_started_at) return null;
  const r = effectiveRound(s) - s.current_round;
  return new Date(new Date(s.round_started_at).getTime() + (r + 1) * s.rotation_minutes * 60_000).toISOString();
}

// Góc hiện tại của một nhóm (null = đã đi hết các góc)
export function stationIndexFor(round: number, g: any, n: number) {
  if (n === 0) return null;
  const gr = Math.max(0, round + g.extra_offset);   // nhóm bị lùi quá vòng đầu → ở góc xuất phát
  if (gr >= n) return null;
  return (((g.start_offset + gr) % n) + n) % n;
}

// Giới hạn số lần gọi theo khoá (IP, email…) trong một khoảng thời gian — chống dò mã phiên, dò mật khẩu
export async function rateLimit(key: string, max: number, windowSec: number) {
  const [rl] = await sql()`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSec}) then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSec}) then now() else rate_limits.window_start end
    returning count`;
  if (Math.random() < 0.02) await sql()`delete from rate_limits where window_start < now() - interval '1 day'`;
  return rl.count <= max;
}

// Đã vượt ngưỡng chưa (không tăng bộ đếm)
export async function overLimit(key: string, max: number, windowSec: number) {
  const [r] = await sql()`select count from rate_limits where key = ${key} and window_start > now() - make_interval(secs => ${windowSec})`;
  return !!r && r.count >= max;
}

export function clientIp(req: any) {
  const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown');
}

export const isUuid = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export async function newJoinCodes() {
  const db = sql();
  for (let i = 0; i < 50; i++) {
    const code = randomDigits(4);
    const [hit] = await db`select 1 from sessions where join_code = ${code} and status <> 'ended'`;
    if (!hit) return { join: code, observer: randomDigits(6) };
  }
  throw new Error('Không tạo được mã phiên, thử lại.');
}

// HS vào muộn: tự xếp vào nhóm ít người nhất (nếu thầy/cô đã chia nhóm)
export async function ensureInGroup(sessionId: string, studentId: string): Promise<string | null> {
  const db = sql();
  const [cur] = await db`
    select gm.group_id from group_members gm join groups g on g.id = gm.group_id
    where g.session_id = ${sessionId} and gm.student_id = ${studentId}`;
  if (cur) return cur.group_id;
  const [g] = await db`
    select g.id, count(gm.student_id)::int n from groups g
    left join group_members gm on gm.group_id = g.id
    where g.session_id = ${sessionId}
    group by g.id order by n, g.created_at limit 1`;
  if (!g) return null;
  await db`insert into group_members (group_id, student_id) values (${g.id}, ${studentId}) on conflict do nothing`;
  return g.id;
}

// Chia nhóm: ngẫu nhiên hoặc cân bằng nam/nữ
export function makeGroups<T extends { id: string; gender: string }>(students: T[], count: number, mode: 'random' | 'gender_balanced') {
  const shuffle = <X,>(a: X[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const buckets: T[][] = Array.from({ length: count }, () => []);
  let order: T[];
  if (mode === 'gender_balanced') {
    const m = shuffle(students.filter((s) => s.gender === 'male'));
    const f = shuffle(students.filter((s) => s.gender === 'female'));
    const o = shuffle(students.filter((s) => s.gender !== 'male' && s.gender !== 'female'));
    order = [...m, ...f, ...o];
  } else order = shuffle(students);
  // Rải vòng: nhóm nào ít người nhất thì nhận tiếp → các nhóm lệch nhau tối đa 1 bạn
  order.forEach((s, i) => buckets[i % count].push(s));
  return buckets;
}

export const vnNow = () => new Date().toISOString();
