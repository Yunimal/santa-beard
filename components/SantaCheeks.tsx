"use client";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression, EXPR } from "./santaExpressions";
import { overlayStore } from "@/stores/overlayStore";

// Santa.tsx가 head material에 주입하는 uniforms — 여기서 매 프레임 업데이트
export type BlushUniforms = {
  uBlushStrength: { value: number };
  uBlushColor:    { value: THREE.Color };
  uBlushCenterL:  { value: THREE.Vector2 };
  uBlushCenterR:  { value: THREE.Vector2 };
  uBlushRadiusX:  { value: number };
  uBlushRadiusY:  { value: number };
  uBlushSoftness: { value: number };
};

const BLUSH = {
  color:        "#ff7777",
  centerX:      0.21,
  centerY:      0.30,
  radiusX:      0.10,
  radiusY:      0.07,
  softness:     0.55,
  leftAdjX:    -0.01,
  leftAdjY:     0.00,
  rightAdjX:    0.01,
  rightAdjY:    0.00,
};

export function SantaCheeks({
  expression,
  uniforms,
  faceX,
}: {
  expression: Expression;
  uniforms: BlushUniforms;
  faceX: number;
}) {
  const {
    blushMax, blushColor,
    blushCenterX, blushCenterY,
    blushRadiusX, blushRadiusY, blushSoftness,
    blushLeftAdjX, blushLeftAdjY,
    blushRightAdjX, blushRightAdjY,
  } = useControls("볼터치", {
    blushMax:       { value: 1.0,            min: 0.0,   max: 2.0,  step: 0.05,  label: "진하기" },
    blushColor:     { value: BLUSH.color,                                          label: "색" },
    blushCenterX:   { value: BLUSH.centerX,  min: 0.0,   max: 0.3,  step: 0.005, label: "볼 중심 X (얼굴 기준)" },
    blushCenterY:   { value: BLUSH.centerY,  min: 0.1,   max: 0.6,  step: 0.005, label: "볼 중심 Y" },
    blushRadiusX:   { value: BLUSH.radiusX,  min: 0.01,  max: 0.3,  step: 0.005, label: "가로 반경" },
    blushRadiusY:   { value: BLUSH.radiusY,  min: 0.01,  max: 0.2,  step: 0.005, label: "세로 반경" },
    blushSoftness:  { value: BLUSH.softness, min: 0.0,   max: 1.0,  step: 0.05,  label: "softness" },
    blushLeftAdjX:  { value: BLUSH.leftAdjX,  min: -0.05, max: 0.05, step: 0.001, label: "왼쪽 볼 X 미세조정" },
    blushLeftAdjY:  { value: BLUSH.leftAdjY,  min: -0.05, max: 0.05, step: 0.001, label: "왼쪽 볼 Y 미세조정" },
    blushRightAdjX: { value: BLUSH.rightAdjX, min: -0.05, max: 0.05, step: 0.001, label: "오른쪽 볼 X 미세조정" },
    blushRightAdjY: { value: BLUSH.rightAdjY, min: -0.05, max: 0.05, step: 0.001, label: "오른쪽 볼 Y 미세조정" },
  });

  const opacity = useRef(EXPR["idle"].blushOpacity);

  useFrame((_, delta) => {
    const { pullTension, pullMaxIntensity } = overlayStore.get();
    const target = expression === "pull1"
      ? EXPR.pull1.blushOpacity * (pullTension * pullMaxIntensity)
      : EXPR[expression].blushOpacity;
    const t = 1 - Math.exp(-15 * delta);
    opacity.current += (target - opacity.current) * t;

    uniforms.uBlushStrength.value = opacity.current * blushMax;
    uniforms.uBlushColor.value.set(blushColor);
    uniforms.uBlushCenterL.value.set(faceX - blushCenterX + blushLeftAdjX,  blushCenterY + blushLeftAdjY);
    uniforms.uBlushCenterR.value.set(faceX + blushCenterX + blushRightAdjX, blushCenterY + blushRightAdjY);
    uniforms.uBlushRadiusX.value  = blushRadiusX;
    uniforms.uBlushRadiusY.value  = blushRadiusY;
    uniforms.uBlushSoftness.value = blushSoftness;
  });

  return null;
}
