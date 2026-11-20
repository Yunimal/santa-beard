import { supabase } from '@/lib/supabaseServer';
import { NextResponse } from 'next/server';

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const secret = process.env.SUPABASE_SECRET_KEY ?? '';

  const env = {
    url_prefix: url.slice(0, 30),
    secret_present: secret.length > 0,
    secret_prefix: secret.slice(0, 10),
  };

  const { data, error } = await supabase
    .from('wishes')
    .select('id')
    .limit(1);

  if (error) {
    const detail = {
      ok: false,
      env,
      error: {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
        status: (error as { status?: number }).status,
      },
    };
    console.error('[health] DB error:', JSON.stringify(detail, null, 2));
    return NextResponse.json(detail, { status: 500 });
  }

  return NextResponse.json({ ok: true, env, wishes_sample: data });
}
