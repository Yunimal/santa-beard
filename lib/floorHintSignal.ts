// 바닥 힌트 → BeardFloor 글로우 반짝임 요청 채널
type Callback = () => void;
let _glowFlashCb: Callback | null = null;

export function onGlowFlashRequest(cb: Callback): () => void {
  _glowFlashCb = cb;
  return () => { if (_glowFlashCb === cb) _glowFlashCb = null; };
}

export function requestGlowFlash(): void {
  _glowFlashCb?.();
}
