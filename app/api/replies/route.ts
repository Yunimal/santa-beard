import { supabase } from '@/lib/supabaseServer';
import { checkSafety } from '@/lib/analyzeWish';
import { checkReplyLimit } from '@/lib/rateLimits';
import { isDevRequest } from '@/lib/serverDevAuth';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const { device_id, my_wish_id, target_wish_id, text } = body as Record<string, unknown>;

  if (typeof device_id !== 'string' || !device_id) {
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }
  if (typeof text !== 'string' || text.trim().length < 1 || text.trim().length > 100) {
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }
  if (typeof my_wish_id !== 'number' || typeof target_wish_id !== 'number') {
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }

  const dev = isDevRequest(req);

  // 안전 검사는 개발 모드에도 항상 실행
  const [limitReached, safety] = await Promise.all([
    dev ? Promise.resolve(false) : checkReplyLimit(device_id),
    checkSafety(text.trim()),
  ]);

  if (limitReached) {
    return NextResponse.json({ error: 'daily_limit' }, { status: 429 });
  }
  if (safety === 'abusive') {
    return NextResponse.json({ error: 'abusive' }, { status: 422 });
  }
  if (safety === 'crisis') {
    return NextResponse.json({ error: 'crisis' }, { status: 422 });
  }

  const { data, error } = await supabase.rpc('submit_reply', {
    p_device_id:      device_id,
    p_my_wish_id:     my_wish_id,
    p_target_wish_id: target_wish_id,
    p_text:           text.trim(),
  });

  if (error) {
    console.error('[replies] RPC error:', error.message);
    return NextResponse.json({ error: 'db_error' }, { status: 500 });
  }

  if (!data || (data as unknown[]).length === 0) {
    return NextResponse.json({ error: 'db_error' }, { status: 500 });
  }

  const row = (data as Array<{
    ok: boolean;
    error_code: string;
    out_bonus_percent: number;
    out_reply_color: string;
  }>)[0];

  if (!row.ok) {
    const errorCode = row.error_code === 'full' ? 'full' : 'invalid';
    return NextResponse.json({ error: errorCode }, { status: 400 });
  }

  return NextResponse.json({
    ok:                 true,
    brightnessIncrease: row.out_bonus_percent,
    replyColor:         row.out_reply_color,
  });
}
