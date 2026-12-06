import type { Req, Res } from './http.js';

export interface Ctx {
  req: Req;
  res: Res;
  params: Record<string, string>;
  query: URLSearchParams;
  body: any;
}
type Handler = (c: Ctx) => Promise<unknown> | unknown;
interface Route { method: string; re: RegExp; keys: string[]; h: Handler; raw: boolean }

export class Router {
  routes: Route[] = [];
  add(method: string, path: string, h: Handler, raw = false) {
    const keys: string[] = [];
    const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    this.routes.push({ method, re, keys, h, raw });
  }
  get(p: string, h: Handler) { this.add('GET', p, h); }
  post(p: string, h: Handler) { this.add('POST', p, h); }
  put(p: string, h: Handler) { this.add('PUT', p, h); }
  patch(p: string, h: Handler) { this.add('PATCH', p, h); }
  del(p: string, h: Handler) { this.add('DELETE', p, h); }
  // raw = tự đọc body và tự trả lời (dùng cho các bước LTI trả HTML/redirect)
  raw(method: string, p: string, h: Handler) { this.add(method, p, h, true); }
  match(method: string, path: string) {
    for (const r of this.routes) {
      if (r.method !== method && !(r.method === 'GET' && method === 'HEAD')) continue;
      const m = r.re.exec(path);
      if (m) return { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
    }
    return null;
  }
}
