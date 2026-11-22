export const TARGET_PULLS = 30000;
export const START_AT    = "2026-12-10T00:00:00+09:00";
export const END_AT      = "2026-12-25T00:00:00+09:00";

export function computeBeardAmount(pulledCount: number, now: Date = new Date()): number {
  const start = new Date(START_AT).getTime();
  const end   = new Date(END_AT).getTime();
  const t     = now.getTime();

  const datePct = t < start ? 0 : t > end ? 1 : (t - start) / (end - start);
  const pullPct = pulledCount / TARGET_PULLS;

  return Math.max(0, Math.min(1, 1 - Math.max(pullPct, datePct)));
}
