import { supabase } from '@/lib/supabaseServer';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const { device_id, target_wish_id } = body as Record<string, unknown>;

  if (typeof device_id !== 'string' || !device_id) {
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }
  if (typeof target_wish_id !== 'number') {
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }

  // reserved_by가 device_id일 때만 예약 해제 (다른 사람 예약은 건드리지 않음)
  const { error } = await supabase
    .from('wishes')
    .update({ reserved_until: null, reserved_by: null })
    .eq('id', target_wish_id)
    .eq('reserved_by', device_id);

  if (error) {
    console.error('[release] update error:', error.message);
    return NextResponse.json({ error: 'db_error' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
