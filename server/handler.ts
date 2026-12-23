import { Router } from './router.js';
import { HttpError, esc, messagePage, readBody, sendHtml, sendJson, type Req, type Res } from './http.js';
import { teacherRoutes } from './routes/teacher.js';
import { studentRoutes } from './routes/student.js';
import { ltiFinish, ltiLaunch, ltiLogin } from './lti/oidc.js';
import { toolKeys } from './lti/config.js';
import { aiEnabled } from './ai.js';
import { env } from './env.js';
import { requestEnd, requestStart, resetSql, sql } from './db.js';

const router = new Router();
teacherRoutes(router);
studentRoutes(router);

// ── Đường dẫn LTI 1.3 (khai ở trang Quản trị của nền tảng) ──
router.raw('GET', '/lti/login', ({ req, res }) => ltiLogin(req, res));
router.raw('POST', '/lti/login', ({ req, res }) => ltiLogin(req, res));
router.raw('POST', '/lti/launch', ({ req, res }) => ltiLaunch(req, res));
router.raw('POST', '/lti/finish', ({ req, res }) => ltiFinish(req, res));
router.get('/lti/jwks', async () => ({ keys: [(await toolKeys()).jwk] }));
// Kiểm tra sau khi triển khai: có vào được CSDL không, đang dùng ngăn (schema) nào
router.get('/api/health', async () => {
  let database: string;
  try {
    const [r] = await sql()`select current_schema() s, (select count(*)::int from information_schema.tables where table_schema = current_schema() and table_name = 'sessions') ok`;
    database = r.ok ? `đã kết nối (ngăn ${r.s})` : `kết nối được nhưng ngăn ${r.s} chưa có bảng của GócHọc`;
  } catch (e: any) { database = 'LỖI: ' + String(e?.message || e).slice(0, 160); }
  return { ok: true, database, ai: aiEnabled(), lti: !!env.ltiConfig, time: new Date().toISOString() };
});

function pathOf(req: Req) {
  const u = new URL(req.url || '/', 'http://x');
  // Vercel: vercel.json chuyển /lti/* và /api/* về /api/index?route=...
  const route = u.searchParams.get('route');
  if (u.pathname.startsWith('/api/index') && route) {
    u.searchParams.delete('route');
    return { path: route.startsWith('/') ? route : '/' + route, query: u.searchParams };
  }
  return { path: u.pathname, query: u.searchParams };
}

// Quá hạn này thì trả 503 (máy HS giữ bài và tự gửi lại) trước khi Vercel cắt ở giây 30
const REQUEST_TIMEOUT_MS = () => Number(process.env.DB_REQUEST_TIMEOUT_MS) || 25_000;

export async function handle(req: Req, res: Res) {
  requestStart();
  let ended = false;
  const end = () => { if (!ended) { ended = true; requestEnd(); } };
  const timer = setTimeout(() => {
    resetSql(); end();
    if (res.writableEnded) return;
    if ((req.url || '').includes('/lti/')) sendHtml(res, 503, messagePage('Chưa mở được GócHọc AI', 'Máy chủ đang bận. Em mở lại sau ít giây nhé.'));
    else sendJson(res, 503, { error: 'Máy chủ đang bận, thử lại sau ít giây nhé.' });
  }, REQUEST_TIMEOUT_MS());
  try { await route(req, res); } finally { clearTimeout(timer); end(); }
}

async function route(req: Req, res: Res) {
  const { path, query } = pathOf(req);
  const isLti = path.startsWith('/lti/');
  try {
    const m = router.match(req.method || 'GET', path);
    if (!m) throw new HttpError(404, 'Không có đường dẫn này.');
    if (m.route.raw) { await m.route.h({ req, res, params: m.params, query, body: null }); return; }
    const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method || '') ? (await readBody(req)).json : {};
    const out = await m.route.h({ req, res, params: m.params, query, body: body || {} });
    if (!res.writableEnded) sendJson(res, 200, out ?? { ok: true });
  } catch (e: any) {
    // Mã không đúng định dạng (vd. id không phải UUID) → 400 thay vì lỗi máy chủ
    const pgBad = e?.code === '22P02' || e?.code === '22003' || e?.code === '23503';
    const status = e instanceof HttpError ? e.status : pgBad ? 400 : 500;
    if (status === 500) console.error(e);
    const msg = e instanceof HttpError ? e.message : pgBad ? 'Dữ liệu gửi lên không hợp lệ.' : 'Máy chủ gặp lỗi, thầy/cô thử lại sau nhé.';
    if (res.writableEnded) return;
    if (isLti && req.method === 'POST' || path === '/lti/login') sendHtml(res, status, messagePage('Chưa mở được GócHọc AI', esc(msg)));
    else sendJson(res, status, { error: msg });
  }
}
