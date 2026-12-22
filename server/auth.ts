import { SignJWT, jwtVerify } from 'jose';
import { randomBytes, scrypt as _scrypt, timingSafeEqual, randomInt } from 'node:crypto';
import { promisify } from 'node:util';
import { env } from './env.js';
import { HttpError, type Req } from './http.js';
import { sql } from './db.js';

const scrypt = promisify(_scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, 32);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function checkPassword(pw: string, stored: string | null) {
  if (!stored) return false;
  const [algo, s, k] = stored.split('$');
  if (algo !== 'scrypt') return false;
  const key = await scrypt(pw, Buffer.from(s, 'base64'), 32);
  const want = Buffer.from(k, 'base64');
  return key.length === want.length && timingSafeEqual(key, want);
}

// ── Mã phiên của app ────────────────────────────────────────────
// t = thầy/cô · s = HS dùng máy riêng · g = máy dùng chung của nhóm · o = GV dự giờ
export type Principal =
  | { k: 't'; sub: string }
  | { k: 's'; sub: string; ses: string }
  // act = bạn đang làm bài TRÊN MÁY NÀY (mỗi máy một giá trị: hai máy cùng nhóm không ghi nhầm điểm cho nhau)
  | { k: 'g'; grp: string; ses: string; v: number; act?: string }
  | { k: 'o'; ses: string };

const key = () => new TextEncoder().encode(env.appSecret);

export async function issueToken(p: Principal, hours = 12) {
  return new SignJWT({ ...p } as any)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${hours}h`)
    .setAudience('gochoc-app')
    .sign(key());
}

export async function readPrincipal(req: Req): Promise<Principal | null> {
  const h = String(req.headers.authorization || '');
  if (!h.startsWith('Bearer ')) return null;
  try {
    const { payload } = await jwtVerify(h.slice(7), key(), { audience: 'gochoc-app' });
    return payload as unknown as Principal;
  } catch {
    return null;
  }
}

export async function requireTeacher(req: Req) {
  const p = await readPrincipal(req);
  if (!p || p.k !== 't') throw new HttpError(401, 'Thầy/cô cần đăng nhập lại.');
  return p.sub;
}

// Thầy/cô có quyền với phiên: chủ phiên hoặc đồng GV
export async function requireSessionTeacher(teacherId: string, sessionId: string) {
  const db = sql();
  const [row] = await db`
    select s.id from sessions s
    where s.id = ${sessionId}
      and (s.teacher_id = ${teacherId}
           or exists (select 1 from session_collaborators c where c.session_id = s.id and c.teacher_id = ${teacherId}))`;
  if (!row) throw new HttpError(403, 'Thầy/cô không có quyền với phiên này.');
}

export async function requireSessionOwner(teacherId: string, sessionId: string) {
  const db = sql();
  const [row] = await db`select id from sessions where id = ${sessionId} and teacher_id = ${teacherId}`;
  if (!row) throw new HttpError(403, 'Chỉ thầy/cô tạo phiên mới làm được việc này.');
}

export const randomDigits = (n: number) => Array.from({ length: n }, () => randomInt(10)).join('');
export const randomToken = (bytes = 24) => randomBytes(bytes).toString('base64url');
