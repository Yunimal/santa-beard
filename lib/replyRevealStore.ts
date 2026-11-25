// 답장 성공 연출 상태 — HUD 컴포넌트가 useFrame에서 직접 읽음
export const revealParams = {
  dyeMs:  1000,   // 수염 색 변화 시간 (ms)
  holdMs: 2000,   // 텍스트 유지 시간 (ms)
};

let _startMs   = 0;
let _color: "red" | "green" = "red";
let _active    = false;
let _pending   = false; // API 성공 직후 세팅 → phase="replied" 카메라 판단에 사용
let _dismissMs = 0;    // 탭 → 페이드아웃 시작 시각

export function markRevealPending(): void  { _pending = true; }
export function isRevealPending():  boolean { return _pending; }

export function startReplyReveal(color: "red" | "green"): void {
  _startMs = performance.now();
  _color   = color;
  _active  = true;
  _pending = true;
}

export function resetReplyReveal(): void {
  _active    = false;
  _pending   = false;
  _dismissMs = 0;
}

export function startDismissReveal(): void {
  _dismissMs = performance.now();
}

export function getDismissReveal(): { dismissing: boolean; dismissMs: number } {
  return { dismissing: _dismissMs > 0, dismissMs: _dismissMs };
}

export function getReplyReveal(): { active: boolean; startMs: number; color: "red" | "green" } {
  return { active: _active, startMs: _startMs, color: _color };
}
