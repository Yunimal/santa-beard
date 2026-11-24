export type PullState = "idle" | "grabbing" | "popped" | "released";

type OverlayState = {
  pullState: PullState;
  pullStrandId: number;
  pullTension: number;
  pullMaxIntensity: number;
  pullEndReason: "none" | "released" | "popped";
  pullFingerPos: [number, number, number];  // GLB 로컬 현재 손가락 위치
  pullGrabStartLocal: [number, number, number]; // GLB 로컬 잡은 순간 손가락 위치
  pullPopDir:    [number, number, number];  // GLB 로컬 뽑히는 방향
  pullDragDist:  number;  // 드래그 거리 (GLB 로컬 단위)
  pullPopDist:   number;  // 뽑히는 거리 임계값 (GLB 로컬 단위)
  fps: number;
  strandCount: number;
  showStats: boolean;
  lastPointerEvent: string;
  floorTapInfo: string;
  beardStateInfo: string;
};

let _state: OverlayState = {
  pullState: "idle",
  pullStrandId: -1,
  pullTension: 0,
  pullMaxIntensity: 1.2,
  pullEndReason: "none",
  pullFingerPos: [0, 0, 0],
  pullGrabStartLocal: [0, 0, 0],
  pullPopDir:    [0, 1, 0],
  pullDragDist:  0,
  pullPopDist:   0.35,
  fps: 0,
  strandCount: 0,
  showStats: true,
  lastPointerEvent: "",
  floorTapInfo: "",
  beardStateInfo: "",
};

const _subs = new Set<() => void>();

export const overlayStore = {
  get: (): OverlayState => _state,
  update: (patch: Partial<OverlayState>): void => {
    _state = { ..._state, ...patch };
    _subs.forEach((fn) => fn());
  },
  subscribe: (fn: () => void): (() => void) => {
    _subs.add(fn);
    return () => _subs.delete(fn);
  },
};
