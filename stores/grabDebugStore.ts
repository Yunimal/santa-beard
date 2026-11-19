export type GrabDebugDot = { x: number; y: number };

type GrabDebugState = {
  show: boolean;
  grabRadius: number;
  grabSamples: number;
  dots: GrabDebugDot[];
};

let _state: GrabDebugState = { show: false, grabRadius: 40, grabSamples: 4, dots: [] };

export const grabDebugStore = {
  get: (): GrabDebugState => _state,
  update: (patch: Partial<GrabDebugState>): void => {
    _state = { ..._state, ...patch };
  },
};
