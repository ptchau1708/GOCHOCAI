// Chạy db/schema.sql vào DATABASE_URL: npm run db:migrate
import { readFileSync, existsSync } from 'node:fs';
import postgres from 'postgres';

if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(l); if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const url = process.env.DATABASE_URL;
if (!url) { console.error('Thiếu DATABASE_URL'); process.exit(1); }
const db = postgres(url, { prepare: false, ssl: /localhost|\/tmp/.test(url) ? false : 'require', max: 1 });
await db.unsafe(readFileSync('db/schema.sql', 'utf8'));
console.log('Đã tạo/cập nhật cơ sở dữ liệu.');
await db.end();
