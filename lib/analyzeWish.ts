import 'server-only';
import Anthropic from "@anthropic-ai/sdk";
import { localSafetyCheck } from "./badWords";

export const MODEL = "claude-haiku-5-5";

export type SafetyResult = "ok" | "abusive" | "crisis";

export interface WishAnalysis {
  thickness: number;
  curl: number;
  wish_type: string;
  safety: SafetyResult;
}

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const FALLBACK_WISH_TYPE = "평범하지만 소중한 수염";

function jitter(value: number, amount = 0.12): number {
  return Math.max(0, Math.min(1, value + (Math.random() * 2 - 1) * amount));
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), ms)
    ),
  ]);
}

const ANALYZE_SYSTEM = `산타 수염 분석기입니다. 사용자의 소원을 분석해 JSON으로 반환하세요.

thickness (0.0~1.0): 소원이 얼마나 간절하고 무게감 있는지.
  높음(0.7~1.0): 가족 걱정, 건강, 취업, 돈 걱정, 이별 등 진지하고 간절한 사연
  낮음(0.0~0.3): 장난스럽거나 아주 소소한 소원

curl (0.0~1.0): 소원이 얼마나 엉뚱하고 꼬여 있는지.
  높음(0.7~1.0): 엉뚱하거나 복잡한 사연이 얽힌 소원, 모순된 감정, 꼬인 상황
  낮음(0.0~0.3): 단순하고 직설적인 소원

두 값은 서로 독립적이며 보통 다른 값이다.
예시:
- "로또 1등 당첨시켜주세요" → thickness: 0.7, curl: 0.2 (간절하지만 단순함)
- "고양이가 내 말을 알아듣게 해주세요" → thickness: 0.3, curl: 0.9 (가볍지만 엉뚱함)
- "엄마 수술 잘 되게 해주세요" → thickness: 0.95, curl: 0.15 (매우 간절하고 직설적)
- "전 남친이 힘들었으면 좋겠는데 사실 행복했으면 해요" → thickness: 0.6, curl: 0.85 (무게감 있고 꼬임)
- "다이어트 성공" → thickness: 0.4, curl: 0.2 (소소하고 단순함)

wish_type: "X형 Y 수염" 형태 한국어 레이블 (10자 이내).
  예: "퇴사 갈망형 곱슬 수염", "짝사랑 미련형 꼬인 수염", "다이어트 작심삼일형 가는 수염", "가족 걱정형 굵은 수염"

safety:
  abusive: 욕설, 혐오, 특정인 해침/괴롭힘, 성적 내용
  crisis: 자해·자살·죽고 싶다·사라지고 싶다는 뜻 (직접적이든 간접적이든)
  ok: 그 외 모두 — 장난스럽거나 엉뚱한 소원 포함

JSON만 반환 (설명 없이):
{"thickness": 0.0~1.0, "curl": 0.0~1.0, "wish_type": "...", "safety": "ok"|"abusive"|"crisis"}`;

export async function analyzeWish(text: string): Promise<WishAnalysis> {
  try {
    const response = await withTimeout(
      client.messages.create({
        model: MODEL,
        max_tokens: 150,
        system: ANALYZE_SYSTEM,
        messages: [{ role: "user", content: `소원: "${text}"` }],
      }),
      3000
    );

    const raw = response.content[0].type === "text" ? response.content[0].text.trim() : "";
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("no json");

    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    const safety: SafetyResult = ["ok", "abusive", "crisis"].includes(parsed.safety as string)
      ? (parsed.safety as SafetyResult)
      : "ok";

    const rawThickness = Math.max(0, Math.min(1, Number(parsed.thickness) || 0.5));
    const rawCurl      = Math.max(0, Math.min(1, Number(parsed.curl)      || 0.5));
    const thickness = jitter(rawThickness);
    const curl      = jitter(rawCurl);

    if (process.env.NODE_ENV !== 'production') console.log(`AI 분석: 굵기 ${rawThickness.toFixed(2)}, 곱슬 ${rawCurl.toFixed(2)} → 최종 굵기 ${thickness.toFixed(2)}, 곱슬 ${curl.toFixed(2)}`);

    return {
      thickness,
      curl,
      wish_type: typeof parsed.wish_type === "string" && parsed.wish_type.trim()
        ? parsed.wish_type.trim()
        : FALLBACK_WISH_TYPE,
      safety,
    };
  } catch {
    const thickness = jitter(0.5);
    const curl      = jitter(0.5);
    if (process.env.NODE_ENV !== 'production') console.log(`AI 분석 실패(기본값): 굵기 ${thickness.toFixed(2)}, 곱슬 ${curl.toFixed(2)}`);
    return { thickness, curl, wish_type: FALLBACK_WISH_TYPE, safety: localSafetyCheck(text) };
  }
}

const SAFETY_SYSTEM = `텍스트의 안전을 판정합니다.

safety:
  abusive: 욕설, 혐오, 특정인 해침/괴롭힘, 성적 내용
  crisis: 자해·자살·죽고 싶다·사라지고 싶다는 뜻 (직접적이든 간접적이든)
  ok: 그 외 모두

JSON만 반환: {"safety": "ok"|"abusive"|"crisis"}`;

export async function checkSafety(text: string): Promise<SafetyResult> {
  try {
    const response = await withTimeout(
      client.messages.create({
        model: MODEL,
        max_tokens: 30,
        system: SAFETY_SYSTEM,
        messages: [{ role: "user", content: `텍스트: "${text}"` }],
      }),
      3000
    );

    const raw = response.content[0].type === "text" ? response.content[0].text.trim() : "";
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("no json");

    const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    return ["ok", "abusive", "crisis"].includes(parsed.safety as string)
      ? (parsed.safety as SafetyResult)
      : "ok";
  } catch {
    return localSafetyCheck(text);
  }
}
