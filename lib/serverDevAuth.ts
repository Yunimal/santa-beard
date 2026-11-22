import 'server-only';
import type { NextRequest } from 'next/server';

export function isDevRequest(req: NextRequest): boolean {
  if (process.env.NODE_ENV === 'development') return true;
  const key = req.headers.get('x-dev-key');
  const devKey = process.env.DEV_KEY;
  return !!(devKey && key && key === devKey);
}
