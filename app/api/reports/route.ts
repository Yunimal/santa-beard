import { supabase } from '@/lib/supabaseServer';
import { LIMITS } from '@/lib/limits';
import { NextRequest, NextResponse } from 'next/server';

const VALID_REASONS = ['abusive', 'personal_info', 'etc'] as const;

export async function POST(req: NextRequest) {
  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const { device_id, target_type, target_id, reason } = body as Record<string, unknown>;

  if (typeof device_id !== 'string' || !device_id) {
    console.error('[reports] 유효하지 않은 device_id:', device_id);
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }
  if (target_type !== 'wish' && target_type !== 'reply') {
    console.error('[reports] 유효하지 않은 target_type:', target_type);
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }
  if (typeof target_id !== 'number') {
    console.error('[reports] target_id가 number가 아님:', typeof target_id, target_id);
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }
  if (typeof reason !== 'string' || !VALID_REASONS.includes(reason as typeof VALID_REASONS[number])) {
    console.error('[reports] 유효하지 않은 reason:', reason);
    return NextResponse.json({ error: 'invalid' }, { status: 400 });
  }

  console.log(`[reports] 신고 수신: ${target_type} id=${target_id} device=${device_id.slice(0, 8)}... reason=${reason}`);

  const { error: insertErr } = await supabase
    .from('reports')
    .insert({ device_id, target_type, target_id, reason });

  if (insertErr) {
    if (insertErr.code === '23505') {
      console.log(`[reports] 중복 신고 무시: ${target_type} ${target_id}`);
      return NextResponse.json({ ok: true });
    }
    console.error(`[reports] insert 실패 (code: ${insertErr.code}):`, insertErr.message);
    return NextResponse.json({ error: 'db_error' }, { status: 500 });
  }

  // UNIQUE(device_id, target_type, target_id) 덕분에 count = 서로 다른 신고자 수
  const { count, error: countErr } = await supabase
    .from('reports')
    .select('id', { count: 'exact', head: true })
    .eq('target_type', target_type)
    .eq('target_id', target_id);

  if (countErr) {
    console.error('[reports] count 조회 실패:', countErr.message);
  }

  const reportCount = count ?? 0;
  console.log(`[reports] 현재 신고 수: ${target_type} ${target_id} → ${reportCount}건`);

  if (reportCount >= LIMITS.REPORT_BLOCK_THRESHOLD) {
    const table = target_type === 'wish' ? 'wishes' : 'replies';
    const { error: blockErr } = await supabase
      .from(table)
      .update({ status: 'blocked' })
      .eq('id', target_id);

    if (blockErr) {
      console.error(`[reports] blocked 처리 실패: ${table} id=${target_id}:`, blockErr.message);
    } else {
      console.log(`[reports] 신고 대상: ${target_type} ${target_id}, 신고 수: ${reportCount}, blocked 처리됨`);
    }
  }

  return NextResponse.json({ ok: true });
}
