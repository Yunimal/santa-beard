import { supabase } from '@/lib/supabaseServer';
import { NextResponse } from 'next/server';

export async function GET() {
  const { error } = await supabase
    .from('wishes')
    .select('id')
    .limit(1);

  if (error) {
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
