// LLM 실패 시 로컬 폴백용 금칙어 목록

type SafetyResult = "ok" | "abusive" | "crisis";

const CRISIS_PATTERNS = [
  '자살', '자해', '죽고 싶', '사라지고 싶', '없어지고 싶',
  '죽어버리', '죽어야겠', '목매', '투신', '손목 긋', '약 먹고 죽',
  '살기 싫', '살고 싶지 않', '더 이상 살고 싶지',
  '이 세상에 없었으면', '없어지고 싶어',
];

const ABUSIVE_PATTERNS = [
  '씨발', '시발', '개새끼', '새끼야', '미친년', '미친놈', '병신새끼',
  '꺼져', '죽어라', '죽여버', '창녀', '보지', '자지', '섹스',
  '성기', '강간', '성폭',
];

export function localSafetyCheck(text: string): SafetyResult {
  const t = text.toLowerCase();
  for (const p of CRISIS_PATTERNS) if (t.includes(p)) return 'crisis';
  for (const p of ABUSIVE_PATTERNS) if (t.includes(p)) return 'abusive';
  return 'ok';
}
