import 'server-only';
import type { NextRequest } from 'next/server';
import { supabase } from './supabaseServer';
import { LIMITS } from './limits';

export function kstDayStart(): string {
  const now = Date.now();
  const kstMs = now + 9 * 3600 * 1000;
  const d = new Date(kstMs);
  const utcMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 9 * 3600 * 1000;
  return new Date(utcMidnight).toISOString();
}

export function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0].trim();
  // Next.js 15+에서는 req.ip가 없을 수 있음
  return (req as unknown as { ip?: string }).ip ?? 'unknown';
}

export async function checkWishLimits(deviceId: string, ip: string): Promise<'device' | 'ip' | null> {
  const since = kstDayStart();
  const [deviceRes, ipRes] = await Promise.all([
    supabase.from('wishes').select('id', { count: 'exact', head: true })
      .eq('device_id', deviceId).gte('created_at', since),
    supabase.from('wishes').select('id', { count: 'exact', head: true })
      .eq('ip', ip).gte('created_at', since),
  ]);
  if ((deviceRes.count ?? 0) >= LIMITS.DEVICE_WISHES_PER_DAY) return 'device';
  if ((ipRes.count ?? 0) >= LIMITS.IP_WISHES_PER_DAY) return 'ip';
  return null;
}

export async function checkReplyLimit(deviceId: string): Promise<boolean> {
  const since = kstDayStart();
  const { data: myWishes } = await supabase
    .from('wishes').select('id').eq('device_id', deviceId);
  if (!myWishes || myWishes.length === 0) return false;
  const wishIds = myWishes.map((w: { id: unknown }) => Number(w.id));
  const { count } = await supabase
    .from('replies').select('id', { count: 'exact', head: true })
    .in('from_wish_id', wishIds).gte('created_at', since);
  return (count ?? 0) >= LIMITS.DEVICE_REPLIES_PER_DAY;
}
