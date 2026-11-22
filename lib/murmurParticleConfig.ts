// 흘러나오는 글자 파티클 설정 ── 나중에 여기서만 바꾸면 됨

export const SOURCE_TEXT =
  "제소원은로또당첨되게해주세요행복했으면좋겠어요사랑하는사람가족모두건강했으면좋겠어요친구랑화해하고싶어요남자친구사귀고싶어요";

export const SYMBOLS = ["~", "!", "☆", "·", "♡", "✦", "✿", "°", "별", "꿈", "빛"];

// 1~4글자 무작위 조각 + 기호를 섞은 파티클 풀 (최초 1회 생성)
function buildPool(): string[] {
  const chars = Array.from(SOURCE_TEXT);
  const seen  = new Set<string>(SYMBOLS);
  const pool: string[] = [...SYMBOLS];

  let attempts = 0;
  while (pool.length < 42 && attempts < 1000) {
    attempts++;
    const len   = 1 + Math.floor(Math.random() * 4);
    const start = Math.floor(Math.random() * Math.max(1, chars.length - len + 1));
    const chunk = chars.slice(start, start + len).join("");
    if (!seen.has(chunk)) {
      pool.push(chunk);
      seen.add(chunk);
    }
  }
  return pool;
}

export const PARTICLE_POOL: string[] = buildPool();
