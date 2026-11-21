import { supabase } from '@/lib/supabaseServer';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  const { tokens } = body as Record<string, unknown>;
  if (!Array.isArray(tokens) || tokens.length === 0) {
    return NextResponse.json({ wishes: [] });
  }

  const validTokens = tokens
    .filter((t): t is string => typeof t === 'string' && t.length > 0)
    .slice(0, 50);

  if (validTokens.length === 0) return NextResponse.json({ wishes: [] });

  const { data: wishes, error: wishErr } = await supabase
    .from('wishes')
    .select('id, text, reply_count, curl, thickness')
    .in('owner_token', validTokens)
    .neq('status', 'blocked');

  if (wishErr || !wishes || wishes.length === 0) {
    return NextResponse.json({ wishes: [] });
  }

  const wishIds = wishes.map((w) => Number(w.id));

  const { data: replies } = await supabase
    .from('replies')
    .select('id, wish_id, from_wish_id, text, created_at')
    .in('wish_id', wishIds)
    .eq('status', 'active')
    .order('created_at', { ascending: true });

  const repliesByWish = new Map<
    number,
    Array<{ id: number; text: string; created_at: string; from_wish_id: number }>
  >();
  for (const r of replies ?? []) {
    const wid = Number(r.wish_id);
    const list = repliesByWish.get(wid) ?? [];
    list.push({
      id: Number(r.id),
      text: r.text as string,
      created_at: r.created_at as string,
      from_wish_id: Number(r.from_wish_id),
    });
    repliesByWish.set(wid, list);
  }

  const result = wishes.map((w) => ({
    id: Number(w.id),
    text: w.text as string,
    reply_count: Number(w.reply_count),
    curl: Number(w.curl),
    thickness: Number(w.thickness),
    replies: repliesByWish.get(Number(w.id)) ?? [],
  }));

  return NextResponse.json({ wishes: result });
}
