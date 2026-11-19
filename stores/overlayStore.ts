export type PullState = "idle" | "grabbing" | "popped" | "released";

type OverlayState = {
  pullState: PullState;
  pullStrandId: number;
  pullTension: number;
  fps: number;
  strandCount: number;
  showStats: boolean;
};

let _state: OverlayState = {
  pullState: "idle",
  pullStrandId: -1,
  pullTension: 0,
  fps: 0,
  strandCount: 0,
  showStats: true,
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
