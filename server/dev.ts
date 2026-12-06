// Chạy thử trên máy: npm run dev  (cần tệp .env — xem .env.example)
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';

if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"(.*)"$/s, '$1');
  }
}

const { handle } = await import('./handler.js');
const { createServer: createVite } = await import('vite');
const port = Number(process.env.PORT || 5173);
const vite = await createVite({ server: { middlewareMode: true }, appType: 'spa' });

createServer((req, res) => {
  const p = (req.url || '/').split('?')[0];
  if (p.startsWith('/api/') || p.startsWith('/lti/')) { void handle(req as any, res); return; }
  vite.middlewares(req, res, () => { res.statusCode = 404; res.end(); });
}).listen(port, () => console.log(`GócHọc AI: http://localhost:${port}`));
