export type GrabDebugDot = { x: number; y: number };

type GrabDebugState = {
  show: boolean;
  grabRadius: number;
  dots: GrabDebugDot[];
};

let _state: GrabDebugState = { show: false, grabRadius: 40, dots: [] };

export const grabDebugStore = {
  get: (): GrabDebugState => _state,
  update: (patch: Partial<GrabDebugState>): void => {
    _state = { ..._state, ...patch };
  },
};
