import { supabase } from '@/lib/supabaseServer';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const { device_id, my_wish_id } = body as Record<string, unknown>;

  if (typeof device_id !== 'string' || !device_id) {
    return NextResponse.json({ error: 'missing_device_id' }, { status: 400 });
  }

  const { data, error } = await supabase.rpc('pick_wish', {
    p_device_id: device_id,
    p_my_wish_id: typeof my_wish_id === 'number' ? my_wish_id : null,
  });

  if (error) {
    console.error('[match] RPC error:', error.message);
    return NextResponse.json({ error: 'db_error' }, { status: 500 });
  }

  if (!data || (data as unknown[]).length === 0) {
    // 이유 판별: 다른 소원이 없음 / 답장 다 참 / 이미 다 봄
    const [{ count: othersCount }, { count: availableCount }] = await Promise.all([
      supabase
        .from('wishes')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'active')
        .neq('device_id', device_id),
      supabase
        .from('wishes')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'active')
        .neq('device_id', device_id)
        .lt('reply_count', 3),
    ]);
    const reason =
      (othersCount ?? 0) === 0  ? 'no_wishes' :
      (availableCount ?? 0) === 0 ? 'all_full'  :
      'all_seen';
    return NextResponse.json({ match: null, reason });
  }

  const row = (data as Array<{ wish_id: unknown; wish_text: unknown }>)[0];
  return NextResponse.json({
    match: {
      id: Number(row.wish_id),
      text: row.wish_text as string,
    },
  });
}
