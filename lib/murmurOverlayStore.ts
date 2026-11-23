// 빛나는 수염의 화면 좌표 — Canvas 안에서 set, HTML 오버레이에서 get

type ScreenPos = { x: number; y: number } | null;

let _pos: ScreenPos = null;
const _subs: Set<() => void> = new Set();

export function setMurmurScreenPos(pos: ScreenPos): void {
  _pos = pos;
}

export function getMurmurScreenPos(): ScreenPos {
  return _pos;
}

// ── 텍스트 파티클 페이드인 엔벨로프 ──────────────────────────────────────────────
let _envelopeStart = -Infinity;
let _envelopeFadeInMs = 2000;

export function startMurmurEnvelope(fadeInMs: number): void {
  _envelopeFadeInMs = fadeInMs;
  _envelopeStart = performance.now();
}

// 0 → 1 (fadeInMs 동안 지수 곡선 증가, 오디오 exponentialRamp과 같은 "처음엔 아주 느리게" 형태)
export function getMurmurEnvelope(): number {
  if (_envelopeStart === -Infinity) return 0;
  const p = Math.min(1, Math.max(0, (performance.now() - _envelopeStart) / _envelopeFadeInMs));
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  // (e^(6p) - 1) / (e^6 - 1) : p=0.5→0.047, p=0.8→0.299, p=0.9→0.548 (오디오 exponential 근사)
  const E6 = 403.4; // Math.exp(6) - 1
  return (Math.exp(6 * p) - 1) / E6;
}
