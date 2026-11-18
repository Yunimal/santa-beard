"use client";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression, EXPR } from "./santaExpressions";

// Santa.tsx가 head material에 주입하는 uniforms — 여기서 매 프레임 업데이트
export type BlushUniforms = {
  uBlushL:       { value: THREE.Vector3 };
  uBlushR:       { value: THREE.Vector3 };
  uBlushRadius:  { value: number };
  uBlushOpacity: { value: number };
  uBlushColor:   { value: THREE.Color };
};

const BLUSH = {
  cx:     0.0,   // 모델 공간 볼 중심 X (symmetric axis)
  x:      0.14,  // 중심에서 가로 거리
  y:      0.38,
  z:      0.30,
  radius: 0.12,
  color:  "#ff9999",
};

export function SantaCheeks({
  expression,
  uniforms,
}: {
  expression: Expression;
  uniforms: BlushUniforms;
}) {
  const { blushCX, blushX, blushY, blushZ, blushRadius, blushColor } = useControls("볼터치", {
    blushCX:     { value: BLUSH.cx,     min: -0.3,  max: 0.3,  step: 0.005, label: "중심 X" },
    blushX:      { value: BLUSH.x,      min: 0.0,   max: 0.40, step: 0.005, label: "좌우 거리" },
    blushY:      { value: BLUSH.y,      min: 0.10,  max: 0.60, step: 0.005, label: "Y" },
    blushZ:      { value: BLUSH.z,      min: 0.20,  max: 0.40, step: 0.005, label: "Z" },
    blushRadius: { value: BLUSH.radius, min: 0.02,  max: 0.40, step: 0.005, label: "반경" },
    blushColor:  { value: BLUSH.color,                                        label: "색" },
  });

  const opacity = useRef(EXPR["idle"].blushOpacity);

  useFrame((_, delta) => {
    const target = EXPR[expression].blushOpacity;
    const t = 1 - Math.exp(-15 * delta);
    opacity.current += (target - opacity.current) * t;

    uniforms.uBlushL.value.set(blushCX - blushX, blushY, blushZ);
    uniforms.uBlushR.value.set(blushCX + blushX, blushY, blushZ);
    uniforms.uBlushRadius.value  = blushRadius;
    uniforms.uBlushOpacity.value = opacity.current;
    uniforms.uBlushColor.value.set(blushColor);
  });

  return null;
}
