import type { IncomingMessage, ServerResponse } from 'node:http';

export type Req = IncomingMessage & { body?: unknown };
export type Res = ServerResponse;

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const bad = (msg: string) => new HttpError(400, msg);
export const denied = (msg = 'Không có quyền.') => new HttpError(403, msg);
export const notFound = (msg = 'Không tìm thấy.') => new HttpError(404, msg);

const MAX_BODY = 1_500_000; // 1.5 MB (ảnh đã nén ở trình duyệt)

export async function readBody(req: Req): Promise<{ json: any; form: URLSearchParams | null }> {
  const ctype = String(req.headers['content-type'] || '');
  // Vercel có thể đã phân tích sẵn
  if (req.body !== undefined && req.body !== null && typeof req.body !== 'string' && !Buffer.isBuffer(req.body)) {
    if (ctype.includes('application/x-www-form-urlencoded')) {
      return { json: req.body, form: new URLSearchParams(req.body as Record<string, string>) };
    }
    return { json: req.body, form: null };
  }
  let raw: string;
  if (typeof req.body === 'string') raw = req.body;
  else if (Buffer.isBuffer(req.body)) raw = req.body.toString('utf8');
  else {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      size += (c as Buffer).length;
      if (size > MAX_BODY) throw new HttpError(413, 'Dữ liệu gửi lên quá lớn.');
      chunks.push(c as Buffer);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (ctype.includes('application/x-www-form-urlencoded')) {
    const form = new URLSearchParams(raw);
    return { json: Object.fromEntries(form), form };
  }
  if (!raw) return { json: {}, form: null };
  try { return { json: JSON.parse(raw), form: null }; }
  catch { throw bad('Dữ liệu không phải JSON.'); }
}

export function sendJson(res: Res, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

export function sendHtml(res: Res, status: number, html: string, extraHeaders: Record<string, string> = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  res.end(html);
}

export function redirect(res: Res, url: string, headers: Record<string, string | string[]> = {}) {
  res.statusCode = 302;
  res.setHeader('Location', url);
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end();
}

export function getCookies(req: Req): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

// Trang thông báo đơn giản (dùng cho lỗi LTI)
export function messagePage(title: string, body: string) {
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;background:#fff8ec;color:#2b2d42;display:grid;place-items:center;min-height:100vh;margin:0}
.c{max-width:520px;background:#fff;border-radius:20px;padding:28px;box-shadow:0 8px 30px #0001;text-align:center}h1{font-size:22px}</style></head>
<body><div class="c"><div style="font-size:48px">🦉</div><h1>${esc(title)}</h1><p>${body}</p></div></body></html>`;
}
