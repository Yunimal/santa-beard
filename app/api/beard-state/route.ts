import { supabase } from "@/lib/supabaseServer";
import { NextResponse } from "next/server";
import { TARGET_PULLS, START_AT, END_AT, computeBeardAmount } from "@/lib/beardConfig";

export async function GET() {
  const { count } = await supabase
    .from("wishes")
    .select("id", { count: "exact", head: true })
    .neq("status", "crisis");

  const pulledCount = count ?? 0;
  const amount = computeBeardAmount(pulledCount);

  return NextResponse.json(
    { pulledCount, target: TARGET_PULLS, startAt: START_AT, endAt: END_AT, amount },
    { headers: { "Cache-Control": "s-maxage=30, stale-while-revalidate=10" } },
  );
}
