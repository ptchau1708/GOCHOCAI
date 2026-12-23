import postgres from 'postgres';
import { env } from './env.js';

// Kết nối Postgres của Supabase qua "Transaction pooler" (cổng 6543) — hợp với máy chủ không trạng thái.
// prepare:false là bắt buộc với pooler chế độ transaction.
let _sql: postgres.Sql | null = null;

// Vercel đóng băng máy chủ giữa hai lượt gọi. Kết nối cũ có thể đã bị phía Supabase cắt mà bên này không hay,
// câu lệnh gửi vào đó sẽ chờ mãi. Vì vậy nghỉ quá vài giây thì bỏ kết nối cũ, mở kết nối mới.
const STALE_MS = 5000;
let running = 0, lastUsed = 0;
export function requestStart() {
  if (running === 0 && _sql && Date.now() - lastUsed > STALE_MS) resetSql();
  running++; lastUsed = Date.now();
}
export function requestEnd() { running = Math.max(0, running - 1); lastUsed = Date.now(); }
export function resetSql() {
  const old = _sql; _sql = null;
  // Câu lệnh đang chạy dở của người khác có 5 giây để xong
  if (old) void old.end({ timeout: 5 }).catch(() => {});
}

export function sql(): postgres.Sql {
  if (!_sql) {
    _sql = postgres(env.databaseUrl, {
      prepare: false,
      max: 5,
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: /localhost|127\.0\.0\.1|host=\/tmp/.test(env.databaseUrl) ? false : 'require',
      transform: { undefined: null },
    });
  }
  return _sql;
}
