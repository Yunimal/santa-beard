// 좌표계: GLB 원본 1× (Y 0→0.95 / X ±0.5 / Z ±0.363), 렌더 시 ×3 확대

export type Expression = "idle" | "pull1" | "pull2" | "happy";

export type ExprTarget = {
  // 눈썹: leva 기준값에서의 차이
  dBrowTiltZ: number; dBrowGap: number; dBrowY: number;
  browAsymDelta: number; // 왼쪽에 더하고 오른쪽에서 뺌
  // 입: leva 기준값에서의 차이 (cy 기준 = -mouthArcDepth)
  dMouthCy1: number; dMouthCy2: number; dMouthWidth: number; dMouthY: number;
  blushOpacity: number;
  eyelidClose: number; painEyeAlpha: number; happyEyeAlpha: number;
  eyeAsymDelta: number; // 왼쪽에 더하고 오른쪽에서 뺌
};

// leva 기준값 (BROW.tiltZ=0.16, BROW.gap=0.03, BROW.y=0.48 / MOUTH.arcDepth=0.03, arcWidth=0.06, y=0.23)
export const EXPR: Record<string, ExprTarget> = {
  idle: {
    dBrowTiltZ: 0, dBrowGap: 0, dBrowY: 0,
    browAsymDelta: 0,
    dMouthCy1: 0, dMouthCy2: 0, dMouthWidth: 0, dMouthY: 0,
    blushOpacity: 0, eyelidClose: 0, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0,
  },
  pull1: {
    dBrowTiltZ: -0.38, dBrowGap: -0.04, dBrowY: -0.02,
    browAsymDelta: -0.10,
    dMouthCy1: 0.038, dMouthCy2: 0.038, dMouthWidth: -0.005, dMouthY: 0,
    blushOpacity: 0.4, eyelidClose: 0.35, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0.25,
  },
  pull2: {
    dBrowTiltZ: 0.22, dBrowGap: 0.01, dBrowY: 0.02,
    browAsymDelta: -0.18,
    dMouthCy1: 0.055, dMouthCy2: 0.005, dMouthWidth: 0.010, dMouthY: 0.005,
    blushOpacity: 0.8, eyelidClose: 0.65, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0.35,
  },
  happy: {
    dBrowTiltZ: -0.08, dBrowGap: -0.03, dBrowY: 0.05,
    browAsymDelta: 0,
    dMouthCy1: -0.040, dMouthCy2: -0.040, dMouthWidth: 0.030, dMouthY: -0.010,
    blushOpacity: 0.3, eyelidClose: 1, painEyeAlpha: 0, happyEyeAlpha: 1,
    eyeAsymDelta: 0,
  },
};
