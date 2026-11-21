import { supabase } from '@/lib/supabaseServer';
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
  if (text.trim().length > 60) {
    return NextResponse.json({ error: 'too_long' }, { status: 400 });
  }
  if (typeof device_id !== 'string' || !device_id) {
    return NextResponse.json({ error: 'missing_device_id' }, { status: 400 });
  }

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

  const thickness = Math.random();
  const curl = Math.random();
  const reply_color = Math.random() < 0.5 ? 'red' : 'green';

  const { data: wish, error: insertErr } = await supabase
    .from('wishes')
    .insert({ text: text.trim(), device_id, thickness, curl, reply_color })
    .select('id, owner_token, thickness, curl')
    .single();

  if (insertErr || !wish) {
    return NextResponse.json({ error: 'db_error' }, { status: 500 });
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
  });
}
