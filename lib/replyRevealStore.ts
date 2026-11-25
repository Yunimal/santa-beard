// 답장 성공 연출 상태 — HUD 컴포넌트가 useFrame에서 직접 읽음
export const revealParams = {
  dyeMs:  1000,   // 수염 색 변화 시간 (ms)
  holdMs: 2000,   // 텍스트 유지 시간 (ms)
};

let _startMs = 0;
let _color: "red" | "green" = "red";
let _active  = false;

export function startReplyReveal(color: "red" | "green"): void {
  _startMs = performance.now();
  _color   = color;
  _active  = true;
}

export function resetReplyReveal(): void {
  _active = false;
}

export function getReplyReveal(): { active: boolean; startMs: number; color: "red" | "green" } {
  return { active: _active, startMs: _startMs, color: _color };
}
