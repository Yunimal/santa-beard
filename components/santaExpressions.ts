// 좌표계: GLB 원본 1× (Y 0→0.95 / X ±0.5 / Z ±0.363), 렌더 시 ×3 확대

export type Expression = "idle" | "pull1" | "pull2" | "happy";

export type ExprTarget = {
  browTiltZ: number; browGap: number; browY: number;
  // browAsymDelta: 왼쪽 browTiltZ에 더하고 오른쪽에서 뺌 (leva scale로 조절)
  browAsymDelta: number;
  mouthCy1: number; mouthCy2: number; mouthWidth: number; mouthY: number;
  blushOpacity: number;
  eyelidClose: number; painEyeAlpha: number; happyEyeAlpha: number;
  // eyeAsymDelta: 왼쪽 eyelidClose에 더하고 오른쪽에서 뺌 (leva scale로 조절)
  eyeAsymDelta: number;
};

export const EXPR: Record<string, ExprTarget> = {
  idle: {
    browTiltZ: 0.16, browGap: 0.03, browY: 0.48,
    browAsymDelta: 0,
    mouthCy1: -0.03, mouthCy2: -0.03, mouthWidth: 0.06, mouthY: 0.23,
    blushOpacity: 0, eyelidClose: 0, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0,
  },
  pull1: {
    browTiltZ: -0.22, browGap: -0.01, browY: 0.46,
    browAsymDelta: -0.10,
    mouthCy1:  0.008, mouthCy2:  0.008, mouthWidth: 0.055, mouthY: 0.23,
    blushOpacity: 0.4, eyelidClose: 0.35, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0.25,
  },
  pull2: {
    browTiltZ:  0.38, browGap:  0.04, browY: 0.50,
    browAsymDelta: -0.18,
    mouthCy1:  0.025, mouthCy2: -0.025, mouthWidth: 0.070, mouthY: 0.235,
    blushOpacity: 0.8, eyelidClose: 0.65, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0.35,
  },
  happy: {
    browTiltZ:  0.08, browGap:  0.00, browY: 0.53,
    browAsymDelta: 0,
    mouthCy1: -0.070, mouthCy2: -0.070, mouthWidth: 0.090, mouthY: 0.22,
    blushOpacity: 0.3, eyelidClose: 1, painEyeAlpha: 0, happyEyeAlpha: 1,
    eyeAsymDelta: 0,
  },
};
