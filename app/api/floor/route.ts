import { supabase } from '@/lib/supabaseServer';
import { NextResponse } from 'next/server';

export async function GET() {
  const { data, error } = await supabase
    .from('wishes')
    .select('id, thickness, curl, reply_count, replies_given, reply_color')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1500);

  if (error) {
    return NextResponse.json({ error: 'db_error' }, { status: 500 });
  }

  return NextResponse.json({ strands: data ?? [] });
}
