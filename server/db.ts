import postgres from 'postgres';
import { env } from './env.js';

// Kết nối Postgres của Supabase qua "Transaction pooler" (cổng 6543) — hợp với máy chủ không trạng thái.
// prepare:false là bắt buộc với pooler chế độ transaction.
let _sql: postgres.Sql | null = null;

export function sql(): postgres.Sql {
  if (!_sql) {
    _sql = postgres(env.databaseUrl, {
      prepare: false,
      max: 3,
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: /localhost|127\.0\.0\.1|host=\/tmp/.test(env.databaseUrl) ? false : 'require',
      transform: { undefined: null },
    });
  }
  return _sql;
}
