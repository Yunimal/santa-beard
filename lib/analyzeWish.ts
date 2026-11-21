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

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("timeout")), ms)
    ),
  ]);
}

const ANALYZE_SYSTEM = `산타 수염 분석기입니다. 사용자의 소원을 분석해 JSON으로 반환하세요.

thickness (0.0~1.0): 소원의 무게감·진지함.
  높음(0.7~1.0): 가족 걱정, 건강, 취업, 돈, 이별 등 진지한 사연
  낮음(0.0~0.3): 장난스럽거나 아주 소소한 것

curl (0.0~1.0): 소원의 꼬임·복잡함.
  높음(0.7~1.0): 복잡한 감정, 꼬인 상황, 양가감정
  낮음(0.0~0.3): 단순하고 명확한 소원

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

    return {
      thickness: Math.max(0, Math.min(1, Number(parsed.thickness) || 0.5)),
      curl:      Math.max(0, Math.min(1, Number(parsed.curl) || 0.5)),
      wish_type: typeof parsed.wish_type === "string" && parsed.wish_type.trim()
        ? parsed.wish_type.trim()
        : FALLBACK_WISH_TYPE,
      safety,
    };
  } catch {
    return { thickness: 0.5, curl: 0.5, wish_type: FALLBACK_WISH_TYPE, safety: localSafetyCheck(text) };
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
