// 흔들림 + 오류음의 유일한 실행 진입점
// beardPicking이 여기 기록 함수를 호출하고, playShakeError로 실행 요청을 보냄.
// 엄격한 가드가 통과해야만 triggerShake + playErrorBuzz가 실행됨.

import { devLog } from "@/lib/devMode";
import { playErrorBuzz } from "@/lib/sfxAudio";
import { useGameStore } from "@/stores/gameStore";

type PointerRecord = {
  target: EventTarget | null;
  isTrusted: boolean;
  phaseAtDown: string;
  timestamp: number;
};

let _canvas: HTMLCanvasElement | null = null;
let _lastPointerDown: PointerRecord | null = null;
// 페이즈 전환 없이 시작한 최초 로드에서는 ghost 이벤트 없음 → 1로 시작
let _pointerUpCount = 1;

export function shakeErrorSetCanvas(canvas: HTMLCanvasElement): void {
  _canvas = canvas;
}

export function shakeErrorRecordPointerDown(e: PointerEvent, phaseAtDown: string): void {
  _lastPointerDown = {
    target: e.target,
    isTrusted: e.isTrusted,
    phaseAtDown,
    timestamp: Date.now(),
  };
}

export function shakeErrorRecordPointerUp(): void {
  _pointerUpCount++;
}

// 페이즈가 바뀔 때마다 호출 → 카운터 리셋 (이전 gesture carry-over 차단)
export function shakeErrorOnPhaseChange(): void {
  _pointerUpCount = 0;
}

export function playShakeError(reason: string): void {
  const phase = useGameStore.getState().phase;
  const pd = _lastPointerDown;

  const block = (why: string) => devLog(`[흔들림 차단] ${why}`);

  if (!pd) {
    block("pointerdown 기록 없음");
    return;
  }
  if (!pd.isTrusted) {
    block("isTrusted === false");
    return;
  }
  if (pd.target !== _canvas) {
    block(`target이 캔버스가 아님: ${(pd.target as Element | null)?.tagName ?? "null"}`);
    return;
  }
  if (pd.phaseAtDown !== "intro" && pd.phaseAtDown !== "writing") {
    block(`pointerdown 당시 phase가 intro/writing 아님: ${pd.phaseAtDown}`);
    return;
  }
  if (_pointerUpCount < 1) {
    block(`phase 진입 후 pointerup 없음 (count=${_pointerUpCount}) — 화면 바뀌기 전에 눌린 손가락`);
    return;
  }

  if (process.env.NODE_ENV === "development") {
    const msAgo = Date.now() - pd.timestamp;
    console.trace("[흔들림 실행]");
    devLog(`reason: ${reason}`);
    devLog(`phase: ${phase}`);
    devLog(
      `lastPointerDown: target=${(pd.target as Element | null)?.tagName}, ` +
      `isTrusted=${pd.isTrusted}, phaseAtDown=${pd.phaseAtDown}, ${msAgo}ms 전`,
    );
  }

  useGameStore.getState().triggerShake();
  playErrorBuzz();
}
