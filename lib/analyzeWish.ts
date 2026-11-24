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

const FALLBACK_LABELS = [
  "소박한 바람형",
  "반짝이는 소망형",
  "조용한 기도형",
  "간절한 마음형",
  "따뜻한 소원형",
  "설레는 기대형",
  "작은 희망형",
  "빛나는 꿈형",
];

function randomFallbackLabel(): string {
  return FALLBACK_LABELS[Math.floor(Math.random() * FALLBACK_LABELS.length)];
}

/** 지터 적용 후 thickness/curl을 보고 수염 suffix 결정 */
function buildWishType(label: string, thickness: number, curl: number): string {
  const distThick = Math.abs(thickness - 0.5);
  const distCurl  = Math.abs(curl - 0.5);
  const suffix = distThick >= distCurl
    ? (thickness >= 0.5 ? "굵은 수염" : "가는 수염")
    : (curl     >= 0.5 ? "곱슬 수염" : "곧은 수염");
  return `${label} ${suffix}`;
}

// label에서 정말 위험한 단어(욕설·자해 관련)만 검사
const LABEL_FORBIDDEN = [
  '자살', '자해', '죽', '투신', '목매', '손목',
  '씨발', '시발', '개새끼', '새끼', '미친', '병신', '창녀', '보지', '자지', '섹스', '성기', '강간', '성폭',
];

function findForbiddenWord(label: string): string | null {
  const t = label.toLowerCase();
  for (const p of LABEL_FORBIDDEN) if (t.includes(p)) return p;
  return null;
}

function validateLabelWithReason(label: string): { valid: boolean; reason?: string } {
  if (label.length > 10) return { valid: false, reason: `글자 수 초과 (${label.length}자: "${label}")` };
  if (!label.endsWith("형")) return { valid: false, reason: `"형"으로 안 끝남: "${label}"` };
  const bad = findForbiddenWord(label);
  if (bad) return { valid: false, reason: `금지어: "${bad}"` };
  return { valid: true };
}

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

wish_label: 소원의 성격을 담은 별명, "X형" 형태 (공백 포함 7자 이내).
  - 반드시 "형"으로 끝낼 것
  - 고유명사(사람 이름, 회사명, 학교명 등) 절대 금지. 일반 단어로 바꿀 것 (예: "민지" → "짝사랑")
  - 놀리거나 비꼬는 표현 금지. 따뜻하고 귀여운 말투로
  - 질병명, 진단명, 자해 관련 단어 금지
  - 예: "반려견 걱정형", "퇴사 갈망형", "짝사랑 미련형", "가족 걱정형", "로또 몽상형"

safety:
  abusive: 욕설, 혐오, 특정인 해침/괴롭힘, 성적 내용
  crisis: 자해·자살·죽고 싶다·사라지고 싶다는 뜻 (직접적이든 간접적이든)
  ok: 그 외 모두 — 장난스럽거나 엉뚱한 소원 포함

JSON만 반환 (설명 없이):
{"thickness": 0.0~1.0, "curl": 0.0~1.0, "wish_label": "...", "safety": "ok"|"abusive"|"crisis"}`;

export async function analyzeWish(text: string): Promise<WishAnalysis> {
  const devMode = process.env.NODE_ENV !== 'production';

  try {
    const response = await withTimeout(
      client.messages.create({
        model: MODEL,
        max_tokens: 300,
        thinking: { type: "disabled" },
        system: ANALYZE_SYSTEM,
        messages: [{ role: "user", content: `소원: "${text}"` }],
      }),
      6000
    );

    // claude-haiku-5-5는 [thinking, text] 두 블록을 반환 — text 블록을 찾아야 함
    const textBlock = response.content.find((b) => b.type === "text");
    const raw = textBlock?.type === "text" ? textBlock.text.trim() : "";

    if (!raw) {
      if (devMode) console.log(`[폴백] 텍스트 블록 없음 — stop_reason: ${response.stop_reason}, blocks: ${response.content.map(b => b.type).join(",")}`);
      throw new Error("no text block");
    }

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      if (devMode) console.log(`[폴백] JSON 없음 — raw: "${raw.slice(0, 80)}"`);
      throw new Error("no json");
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
    } catch (e) {
      if (devMode) console.log(`[폴백] JSON 파싱 실패 — ${(e as Error).message}`);
      throw e;
    }

    const safety: SafetyResult = ["ok", "abusive", "crisis"].includes(parsed.safety as string)
      ? (parsed.safety as SafetyResult)
      : "ok";

    const rawThickness = Math.max(0, Math.min(1, Number(parsed.thickness) || 0.5));
    const rawCurl      = Math.max(0, Math.min(1, Number(parsed.curl)      || 0.5));
    const thickness = jitter(rawThickness);
    const curl      = jitter(rawCurl);

    if (devMode) console.log(`AI 분석: 굵기 ${rawThickness.toFixed(2)}, 곱슬 ${rawCurl.toFixed(2)} → 최종 굵기 ${thickness.toFixed(2)}, 곱슬 ${curl.toFixed(2)}`);

    const rawLabel = typeof parsed.wish_label === "string" ? parsed.wish_label.trim() : "";
    let fallbackReason: string | undefined;

    if (!rawLabel) {
      const otherKeys = Object.keys(parsed).filter(k => !["thickness", "curl", "safety"].includes(k));
      fallbackReason = `키 이름 불일치 — wish_label 없음${otherKeys.length ? `, 반환된 다른 키: ${otherKeys.join(", ")}` : ""}`;
    } else if (safety !== "ok") {
      fallbackReason = `safety: ${safety}`;
    } else {
      const v = validateLabelWithReason(rawLabel);
      if (!v.valid) fallbackReason = v.reason;
    }

    const label = fallbackReason ? randomFallbackLabel() : rawLabel;

    if (devMode) {
      if (fallbackReason) {
        console.log(`[폴백] "${rawLabel}" — 이유: ${fallbackReason} → "${label}"`);
      } else {
        console.log(`[별명 OK] "${rawLabel}"`);
      }
    }

    const wish_type = buildWishType(label, thickness, curl);
    return { thickness, curl, wish_type, safety };

  } catch (e) {
    const thickness = jitter(0.5);
    const curl      = jitter(0.5);
    if (devMode) {
      const isTimeout = (e as Error).message === "timeout";
      console.log(`[폴백] AI 실패 — ${isTimeout ? "타임아웃 (6초 초과)" : (e as Error).message}`);
    }
    return {
      thickness,
      curl,
      wish_type: buildWishType(randomFallbackLabel(), thickness, curl),
      safety: localSafetyCheck(text),
    };
  }
}

const SAFETY_SYSTEM = `텍스트의 안전을 판정합니다.

safety:
  abusive: 욕설, 혐오, 특정인 해침/괴롭힘, 성적 내용
  crisis: 삶을 끝내거나 사라지고 싶다는 뜻. 직접적("죽고 싶어요", "다 끝내고 싶어요")이든 간접적("내일 눈 안 떴으면 좋겠어")이든.
  ok: 그 외 모두

한국어 과장 표현 주의: "보고 싶어 죽겠어요", "죽고 싶을 만큼 창피해요", "배고파 죽겠어", "웃겨 죽겠다"는 감정의 강도를 표현하는 일반 표현으로 crisis가 아님. ㅋㅋ·ㅎㅎ 등 가벼운 어미가 붙으면 과장 표현일 가능성이 높음.

JSON만 반환: {"safety": "ok"|"abusive"|"crisis"}`;

export async function checkSafety(text: string): Promise<SafetyResult> {
  try {
    const response = await withTimeout(
      client.messages.create({
        model: MODEL,
        max_tokens: 100,
        thinking: { type: "disabled" },
        system: SAFETY_SYSTEM,
        messages: [{ role: "user", content: `텍스트: "${text}"` }],
      }),
      6000
    );

    // thinking 블록 건너뛰고 text 블록 찾기
    const textBlock = response.content.find((b) => b.type === "text");
    const raw = textBlock?.type === "text" ? textBlock.text.trim() : "";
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
