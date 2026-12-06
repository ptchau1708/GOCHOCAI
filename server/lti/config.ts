import { createRemoteJWKSet, importPKCS8, exportJWK, calculateJwkThumbprint, type KeyLike, type JWK } from 'jose';
import { createPublicKey } from 'node:crypto';
import { env } from '../env.js';
import { HttpError } from '../http.js';

// Một nền tảng LTI 1.3 (OPEN-EDU, Moodle, Canvas…) đã đăng kí app này.
export interface Registration {
  issuer: string;
  clientId: string;
  authLoginUrl: string;   // OIDC auth của nền tảng
  authTokenUrl: string;   // xin access token
  authAudience: string;   // aud của client_assertion
  keySetUrl: string;      // JWKS của nền tảng
  deploymentIds: string[];
  isDefault: boolean;
}

// Đọc LTI_CONFIG theo đúng định dạng lti_config.json (pylti1p3) mà OPEN-EDU xuất ra.
// Có thể gộp nhiều nền tảng: { "<issuer A>": [ {...} ], "<issuer B>": [ {...} ] }
let cache: { raw: string; regs: Registration[] } | null = null;

export function registrations(): Registration[] {
  const raw = env.ltiConfig;
  if (cache && cache.raw === raw) return cache.regs;
  const regs: Registration[] = [];
  if (raw.trim()) {
    let obj: Record<string, any>;
    try { obj = JSON.parse(raw); } catch { throw new Error('LTI_CONFIG không phải JSON hợp lệ.'); }
    for (const [issuer, list] of Object.entries(obj)) {
      for (const r of Array.isArray(list) ? list : [list]) {
        regs.push({
          issuer,
          clientId: String(r.client_id),
          authLoginUrl: r.auth_login_url,
          authTokenUrl: r.auth_token_url,
          authAudience: r.auth_audience || r.auth_token_url,
          keySetUrl: r.key_set_url,
          deploymentIds: (r.deployment_ids || []).map(String),
          isDefault: !!r.default,
        });
      }
    }
  }
  cache = { raw, regs };
  return regs;
}

export function findRegistration(iss: string, clientId?: string | null): Registration {
  const list = registrations().filter((r) => r.issuer === iss);
  if (!list.length) throw new HttpError(400, 'Nền tảng này chưa được khai trong cấu hình LTI của app (LTI_CONFIG).');
  if (clientId) {
    const r = list.find((x) => x.clientId === clientId);
    if (!r) throw new HttpError(400, 'client_id không khớp cấu hình LTI của app.');
    return r;
  }
  return list.find((x) => x.isDefault) || list[0];
}

// ── JWKS của nền tảng (có bộ nhớ đệm) ──────────────────────────
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
export function platformJwks(url: string) {
  let j = jwksCache.get(url);
  if (!j) { j = createRemoteJWKSet(new URL(url), { cacheMaxAge: 10 * 60_000, cooldownDuration: 30_000 }); jwksCache.set(url, j); }
  return j;
}

// ── Khóa của app (tool) ────────────────────────────────────────
let toolKey: { priv: KeyLike; jwk: JWK; kid: string; pem: string } | null = null;

export async function toolKeys() {
  if (toolKey) return toolKey;
  const pem = env.ltiPrivateKey;
  if (!pem.includes('PRIVATE KEY')) throw new HttpError(500, 'Chưa đặt LTI_PRIVATE_KEY (chạy "npm run keys" để tạo).');
  const priv = await importPKCS8(pem, 'RS256');
  const pubObj = createPublicKey(pem);
  const jwk = await exportJWK(pubObj);
  const kid = env.ltiKeyId || (await calculateJwkThumbprint(jwk));
  const pubPem = pubObj.export({ type: 'spki', format: 'pem' }).toString();
  toolKey = { priv, jwk: { ...jwk, kid, alg: 'RS256', use: 'sig' }, kid, pem: pubPem };
  return toolKey;
}
