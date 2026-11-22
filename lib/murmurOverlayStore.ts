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
