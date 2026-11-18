"use client";
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression, EXPR } from "./santaExpressions";

// Santa.tsx가 head material에 주입하는 uniforms — 여기서 매 프레임 업데이트
export type BlushUniforms = {
  uBlushStrength:  { value: number };
  uBlushThreshold: { value: number };
  uBlushColor:     { value: THREE.Color };
};

const BLUSH = {
  threshold: 0.15,
  color:     "#ff7777",
};

export function SantaCheeks({
  expression,
  uniforms,
}: {
  expression: Expression;
  uniforms: BlushUniforms;
}) {
  const { blushThreshold, blushMax, blushColor } = useControls("볼터치", {
    blushThreshold: { value: BLUSH.threshold, min: 0.0, max: 0.5, step: 0.005, label: "마스크 기준값" },
    blushMax:       { value: 1.0,             min: 0.0, max: 2.0, step: 0.05,  label: "진하기" },
    blushColor:     { value: BLUSH.color,                                        label: "색" },
  });

  const opacity = useRef(EXPR["idle"].blushOpacity);

  useFrame((_, delta) => {
    const target = EXPR[expression].blushOpacity;
    const t = 1 - Math.exp(-15 * delta);
    opacity.current += (target - opacity.current) * t;

    uniforms.uBlushStrength.value  = opacity.current * blushMax;
    uniforms.uBlushThreshold.value = blushThreshold;
    uniforms.uBlushColor.value.set(blushColor);
  });

  return null;
}
