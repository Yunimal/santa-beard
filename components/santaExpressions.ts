// 좌표계: GLB 원본 1× (Y 0→0.95 / X ±0.5 / Z ±0.363), 렌더 시 ×3 확대

export type Expression = "idle" | "pull1" | "happy" | "sad";

export type ExprTarget = {
  // 눈썹: leva 기준값에서의 차이
  dBrowTiltZ: number; dBrowGap: number; dBrowY: number; dBrowCurve: number;
  browAsymDelta: number; // 왼쪽에 더하고 오른쪽에서 뺌
  // 입: leva 기준값에서의 차이 (기준 = MOUTH의 기본 높이값)
  dMouthYLeft: number; dMouthYLeftPeak: number; dMouthYCenter: number;
  dMouthYRightPeak: number; dMouthYRight: number;
  dMouthWidth: number; dMouthY: number;
  blushOpacity: number;
  eyelidClose: number; painEyeAlpha: number; happyEyeAlpha: number;
  eyeAsymDelta: number; // 왼쪽에 더하고 오른쪽에서 뺌
  dEyeScaleY: number;   // 세로 비율 델타 (기준 eyeScaleY에서의 차이)
};

// 입 기준값 (MOUTH 상수와 맞춤):
//   yLeft=0.00  yLeftPeak=-0.025  yCenter=-0.030  yRightPeak=-0.025  yRight=0.00
//   width=0.07  y=0.24
export const EXPR: Record<string, ExprTarget> = {
  idle: {
    dBrowTiltZ: 0.17, dBrowGap: 0.00, dBrowY: 0.07, dBrowCurve: 0,
    browAsymDelta: 0,
    dMouthYLeft: 0, dMouthYLeftPeak: 0, dMouthYCenter: 0, dMouthYRightPeak: 0, dMouthYRight: 0,
    dMouthWidth: 0, dMouthY: 0,
    blushOpacity: 0, eyelidClose: 0, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0, dEyeScaleY: 0,
  },
  pull1: {
    // 입: 봉우리가 살짝 위로 올라와 꽉 다문 느낌
    // 최종 절대값: (0, +0.01, +0.01, +0.01, 0)
    dBrowTiltZ:  0.28, dBrowGap: -0.04, dBrowY: 0.06, dBrowCurve: -0.010,
    browAsymDelta: -0.10,
    dMouthYLeft: 0, dMouthYLeftPeak: 0.035, dMouthYCenter: 0.040, dMouthYRightPeak: 0.035, dMouthYRight: 0,
    dMouthWidth: 0.00, dMouthY: -0.01,
    blushOpacity: 0.32, eyelidClose: 0.35, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0.225, dEyeScaleY: 0,
  },
  happy: {
    // 입: 더 넓고 깊은 미소
    // 최종 절대값: (0, -0.040, -0.040, -0.040, 0)
    dBrowTiltZ: -0.08, dBrowGap: -0.03, dBrowY: 0.05, dBrowCurve: 0,
    browAsymDelta: 0,
    dMouthYLeft: 0, dMouthYLeftPeak: -0.015, dMouthYCenter: -0.010, dMouthYRightPeak: -0.015, dMouthYRight: 0,
    dMouthWidth: 0.04, dMouthY: 0.02,
    blushOpacity: 0.30, eyelidClose: 1, painEyeAlpha: 0, happyEyeAlpha: 1,
    eyeAsymDelta: 0, dEyeScaleY: 0,
  },
  sad: {
    // 내려놓기 후 서운함. 기본 표정에서 눈썹 기울기+휨+눈 세로 비율만 조정
    dBrowTiltZ: 0.41, dBrowGap: 0.00, dBrowY: 0.07, dBrowCurve: -0.01,
    browAsymDelta: 0,
    dMouthYLeft: 0, dMouthYLeftPeak: 0, dMouthYCenter: 0, dMouthYRightPeak: 0, dMouthYRight: 0,
    dMouthWidth: 0, dMouthY: 0,
    blushOpacity: 0.08, eyelidClose: 0, painEyeAlpha: 0, happyEyeAlpha: 0,
    eyeAsymDelta: 0, dEyeScaleY: -0.20,
  },
};
