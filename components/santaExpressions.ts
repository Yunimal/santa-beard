// 좌표계: GLB 원본 1× (Y 0→0.95 / X ±0.5 / Z ±0.363), 렌더 시 ×3 확대

export type Expression = "idle" | "pull1" | "pull2" | "happy";

export type ExprTarget = {
  // 눈썹: leva 기준값에서의 차이
  dBrowTiltZ: number; dBrowGap: number; dBrowY: number; dBrowCurve: number;
  browAsymDelta: number; // 왼쪽에 더하고 오른쪽에서 뺌
  // 입: leva 기준값에서의 차이 (cy 기준 = -mouthArcDepth)
  dMouthCy1: number; dMouthCy2: number; dMouthWidth: number; dMouthY: number;
  blushOpacity: number;
  eyelidClose: number; painEyeAlpha: number; happyEyeAlpha: number;
  eyeAsymDelta: number; // 왼쪽에 더하고 오른쪽에서 뺌
};

// leva 기준값 = idle 최종값 기준
// (BROW: tiltZ=0.16, gap=0.06, y=0.40 / MOUTH: arcDepth=0.03, arcWidth=0.07, y=0.24)
export const EXPR: Record<string, ExprTarget> = {
  idle: {
    dBrowTiltZ: 0.17, dBrowGap: 0.00, dBrowY: 0.07, dBrowCurve: 0,
    browAsymDelta: 0,
    dMouthCy1: 0, dMouthCy2: 0, dMouthWidth: 0, dMouthY: 0,
    blushOpacity: 0, eyelidClose: 0, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0,
  },
  pull1: {
    // final: browTiltZ=0.44, browY=0.46, browGap=0.02, cy=0.01, mouthWidth=0.07, mouthY=0.23
    dBrowTiltZ:  0.28, dBrowGap: -0.04, dBrowY: 0.06, dBrowCurve: -0.010,
    browAsymDelta: -0.10,
    dMouthCy1: 0.04, dMouthCy2: 0.04, dMouthWidth: 0.00, dMouthY: -0.01,
    blushOpacity: 0.32, eyelidClose: 0.35, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0.225,
  },
  pull2: {
    // final: browTiltZ=0.72, browY=0.45, browGap=0.02, cy1=0.03,cy2=-0.02, mouthWidth=0.09, mouthY=0.23
    dBrowTiltZ:  0.56, dBrowGap: -0.04, dBrowY: 0.05, dBrowCurve: -0.010,
    browAsymDelta: -0.18,
    dMouthCy1: 0.06, dMouthCy2: 0.01, dMouthWidth: 0.02, dMouthY: -0.01,
    blushOpacity: 0.52, eyelidClose: 0.65, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0.105,
  },
  happy: {
    // final: browTiltZ=0.08, browY=0.45, browGap=0.03, cy=-0.04, mouthWidth=0.11, mouthY=0.26
    dBrowTiltZ: -0.08, dBrowGap: -0.03, dBrowY: 0.05, dBrowCurve: 0,
    browAsymDelta: 0,
    dMouthCy1: -0.01, dMouthCy2: -0.01, dMouthWidth: 0.04, dMouthY: 0.02,
    blushOpacity: 0.30, eyelidClose: 1, painEyeAlpha: 0, happyEyeAlpha: 1,
    eyeAsymDelta: 0,
  },
};
