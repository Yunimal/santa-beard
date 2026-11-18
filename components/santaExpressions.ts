// 좌표계: GLB 원본 1× (Y 0→0.95 / X ±0.5 / Z ±0.363), 렌더 시 ×3 확대

export type Expression = "idle" | "frown" | "pain" | "happy";

export type ExprTarget = {
  browTiltZ: number; browGap: number; browY: number;
  mouthCy1: number; mouthCy2: number; mouthWidth: number; mouthY: number;
  blushOpacity: number;
  eyelidClose: number; painEyeAlpha: number; happyEyeAlpha: number;
};

export const EXPR: Record<string, ExprTarget> = {
  idle: {
    browTiltZ: 0.16, browGap: 0.03, browY: 0.48,
    mouthCy1: -0.03, mouthCy2: -0.03, mouthWidth: 0.06, mouthY: 0.23,
    blushOpacity: 0.3, eyelidClose: 0, painEyeAlpha: 0, happyEyeAlpha: 0,
  },
  frown: {
    browTiltZ: -0.25, browGap: -0.01, browY: 0.46,
    mouthCy1:  0.000, mouthCy2:  0.000, mouthWidth: 0.055, mouthY: 0.23,
    blushOpacity: 0.5, eyelidClose: 0, painEyeAlpha: 0, happyEyeAlpha: 0,
  },
  pain: {
    browTiltZ:  0.38, browGap:  0.04, browY: 0.50,
    mouthCy1:  0.025, mouthCy2: -0.025, mouthWidth: 0.070, mouthY: 0.235,
    blushOpacity: 0.9, eyelidClose: 1, painEyeAlpha: 1, happyEyeAlpha: 0,
  },
  happy: {
    browTiltZ:  0.08, browGap:  0.00, browY: 0.53,
    mouthCy1: -0.070, mouthCy2: -0.070, mouthWidth: 0.090, mouthY: 0.22,
    blushOpacity: 0.6, eyelidClose: 1, painEyeAlpha: 0, happyEyeAlpha: 1,
  },
};
