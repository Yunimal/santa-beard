import { supabase } from '@/lib/supabaseServer';
import { analyzeWish } from '@/lib/analyzeWish';
import { checkWishLimits, getClientIp } from '@/lib/rateLimits';
import { isDevRequest } from '@/lib/serverDevAuth';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const { text, device_id } = body as Record<string, unknown>;

  if (typeof text !== 'string' || !text.trim()) {
    return NextResponse.json({ error: 'empty' }, { status: 400 });
  }
  if (text.trim().length > 100) {
    return NextResponse.json({ error: 'too_long' }, { status: 400 });
  }
  if (typeof device_id !== 'string' || !device_id) {
    return NextResponse.json({ error: 'missing_device_id' }, { status: 400 });
  }

  const dev = isDevRequest(req);
  const ip = getClientIp(req);

  if (!dev) {
    // 도배 방지: 1분에 3개 초과 거절
    const oneMinuteAgo = new Date(Date.now() - 60_000).toISOString();
    const { count: recentCount, error: countErr } = await supabase
      .from('wishes')
      .select('id', { count: 'exact', head: true })
      .eq('device_id', device_id)
      .gte('created_at', oneMinuteAgo);

    if (countErr) {
      return NextResponse.json({ error: 'db_error' }, { status: 500 });
    }
    if ((recentCount ?? 0) >= 3) {
      return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
    }

    // 하루 소원 제한 (device_id: 10개, IP: 30개, 한국 시간 자정 기준)
    const dailyLimitHit = await checkWishLimits(device_id, ip);
    if (dailyLimitHit) {
      return NextResponse.json({ error: 'daily_limit' }, { status: 429 });
    }
  }

  // AI 분석 (안전 검사 포함)
  const { thickness, curl, wish_type, safety } = await analyzeWish(text.trim());

  if (safety === 'abusive') {
    return NextResponse.json({ error: 'abusive' }, { status: 422 });
  }

  const reply_color = Math.random() < 0.5 ? 'red' : 'green';
  const status = safety === 'crisis' ? 'crisis' : 'active';

  // wish_type 컬럼이 없으면 아래 insert가 실패합니다.
  // DB에서 실행: ALTER TABLE wishes ADD COLUMN wish_type TEXT;
  const { data: wish, error: insertErr } = await supabase
    .from('wishes')
    .insert({ text: text.trim(), device_id, thickness, curl, wish_type, reply_color, status, ip })
    .select('id, owner_token, thickness, curl')
    .single();

  if (insertErr || !wish) {
    return NextResponse.json({ error: 'db_error' }, { status: 500 });
  }

  // crisis: 저장만 하고 클라이언트에 알림 (수염 뽑기 대신 따뜻한 편지 표시용)
  if (safety === 'crisis') {
    return NextResponse.json({ safety: 'crisis' });
  }

  // 상위 % 계산: active 소원 중 나보다 굵은/곱슬한 비율
  const [totalRes, thickerRes, curlierRes] = await Promise.all([
    supabase.from('wishes').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('wishes').select('id', { count: 'exact', head: true }).eq('status', 'active').gt('thickness', wish.thickness),
    supabase.from('wishes').select('id', { count: 'exact', head: true }).eq('status', 'active').gt('curl', wish.curl),
  ]);

  const total    = totalRes.count ?? 1;
  const thickPct = Math.max(1, Math.round(((thickerRes.count ?? 0) / total) * 100));
  const curlPct  = Math.max(1, Math.round(((curlierRes.count ?? 0) / total) * 100));

  return NextResponse.json({
    id: Number(wish.id),
    owner_token: wish.owner_token as string,
    thickness: Number(wish.thickness),
    curl: Number(wish.curl),
    thickPct,
    curlPct,
    wish_type,
    safety: 'ok',
  });
}
