// Tạo cặp khóa RSA 2048 cho LTI: private.key (giữ bí mật, dán vào LTI_PRIVATE_KEY) và public.key (dán vào OPEN-EDU nếu không dùng JWKS URL)
import { generateKeyPairSync } from 'node:crypto';
import { writeFileSync, existsSync } from 'node:fs';

if (existsSync('private.key')) { console.log('Đã có private.key — xoá đi nếu muốn tạo cặp mới.'); process.exit(0); }
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
writeFileSync('private.key', privateKey, { mode: 0o600 });
writeFileSync('public.key', publicKey);
console.log('Đã tạo private.key và public.key.\nGiá trị cho LTI_PRIVATE_KEY (1 dòng):\n');
console.log(privateKey.trim().replace(/\n/g, '\\n'));
