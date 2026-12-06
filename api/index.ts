// Hàm máy chủ DUY NHẤT trên Vercel (gói Hobby giới hạn 12 hàm) — mọi /api/* và /lti/* đi qua đây.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { handle } from '../server/handler.js';

export const config = { maxDuration: 30 };

export default async function (req: IncomingMessage, res: ServerResponse) {
  await handle(req as any, res);
}
