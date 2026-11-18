"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression, EXPR } from "./santaExpressions";

const BROW = {
  color:  "#ffffff",
  radius: 0.0220,
  length: 0.0730,
  x:      0.0900,
  y:      0.48,
  z:      0.26,
  tiltZ:  0.16,
  gap:    0.03,
};

type Anim = { tiltZL: number; tiltZR: number; gap: number; y: number };

export function SantaBrows({
  expression,
  faceX,
}: {
  expression: Expression;
  faceX: number;
}) {
  const { browY, browZ, browTiltZ, browGap, browAsym } = useControls("눈썹", {
    browY:     { value: BROW.y,     min: 0.30,  max: 0.70, step: 0.005 },
    browZ:     { value: BROW.z,     min: 0.20,  max: 0.40, step: 0.005 },
    browTiltZ: { value: BROW.tiltZ, min: -0.5,  max: 0.5,  step: 0.01  },
    browGap:   { value: BROW.gap,   min: -0.05, max: 0.15, step: 0.005 },
    browAsym:  { value: 1.0,        min: -2.0,  max: 2.0,  step: 0.05, label: "비대칭 강도" },
  });

  // 표정별 델타값 저장소 (leva 조정 사항 유지)
  type BrowDelta = { dBrowTiltZ: number; dBrowGap: number; dBrowY: number };
  const exprDeltasRef = useRef<Record<Expression, BrowDelta>>({
    idle:  { dBrowTiltZ: EXPR.idle.dBrowTiltZ,  dBrowGap: EXPR.idle.dBrowGap,  dBrowY: EXPR.idle.dBrowY  },
    pull1: { dBrowTiltZ: EXPR.pull1.dBrowTiltZ, dBrowGap: EXPR.pull1.dBrowGap, dBrowY: EXPR.pull1.dBrowY },
    pull2: { dBrowTiltZ: EXPR.pull2.dBrowTiltZ, dBrowGap: EXPR.pull2.dBrowGap, dBrowY: EXPR.pull2.dBrowY },
    happy: { dBrowTiltZ: EXPR.happy.dBrowTiltZ, dBrowGap: EXPR.happy.dBrowGap, dBrowY: EXPR.happy.dBrowY },
  });

  const [exprBrow, setExprBrow] = useControls("현재 표정 조정", () => ({
    dBrowTiltZ: { value: EXPR.idle.dBrowTiltZ, min: -0.6, max: 0.6, step: 0.01,  label: "눈썹 기울기" },
    dBrowGap:   { value: EXPR.idle.dBrowGap,   min: -0.1, max: 0.2, step: 0.005, label: "눈썹 간격" },
    dBrowY:     { value: EXPR.idle.dBrowY,     min: -0.2, max: 0.2, step: 0.005, label: "눈썹 높이" },
  }));

  // 표정 전환 시: 현재 델타 저장 → 새 표정 델타 로드
  const prevExprRef   = useRef(expression);
  const latestBrowRef = useRef(exprBrow);
  latestBrowRef.current = exprBrow;

  useEffect(() => {
    const prev = prevExprRef.current;
    if (prev !== expression) {
      exprDeltasRef.current[prev] = { ...latestBrowRef.current };
      setExprBrow(exprDeltasRef.current[expression]);
      prevExprRef.current = expression;
    }
  }, [expression, setExprBrow]);

  const anim = useRef<Anim>({ tiltZL: BROW.tiltZ, tiltZR: BROW.tiltZ, gap: BROW.gap, y: BROW.y });
  const leftRef  = useRef<THREE.Mesh>(null);
  const rightRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    const e = EXPR[expression];
    const baseTiltZ    = browTiltZ + exprBrow.dBrowTiltZ;
    const asymDelta    = e.browAsymDelta * browAsym;
    const targetTiltZL = baseTiltZ + asymDelta;
    const targetTiltZR = baseTiltZ - asymDelta;
    const targetGap    = browGap + exprBrow.dBrowGap;
    const targetY      = browY   + exprBrow.dBrowY;

    const t = 1 - Math.exp(-15 * delta);
    const a = anim.current;
    a.tiltZL += (targetTiltZL - a.tiltZL) * t;
    a.tiltZR += (targetTiltZR - a.tiltZR) * t;
    a.gap    += (targetGap    - a.gap)    * t;
    a.y      += (targetY      - a.y)      * t;

    if (leftRef.current) {
      leftRef.current.position.x = faceX - BROW.x - a.gap;
      leftRef.current.position.y = a.y;
      leftRef.current.rotation.z = Math.PI / 2 + a.tiltZL;
    }
    if (rightRef.current) {
      rightRef.current.position.x = faceX + BROW.x + a.gap;
      rightRef.current.position.y = a.y;
      rightRef.current.rotation.z = -(Math.PI / 2 + a.tiltZR);
    }
  });

  const mat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: BROW.color, roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
    }),
    []
  );

  return (
    <>
      <mesh
        ref={leftRef}
        position={[faceX - BROW.x - BROW.gap, BROW.y, browZ]}
        rotation={[0, 0, Math.PI / 2 + BROW.tiltZ]}
        material={mat}
      >
        <capsuleGeometry args={[BROW.radius, BROW.length, 8, 16]} />
      </mesh>
      <mesh
        ref={rightRef}
        position={[faceX + BROW.x + BROW.gap, BROW.y, browZ]}
        rotation={[0, 0, -(Math.PI / 2 + BROW.tiltZ)]}
        material={mat}
      >
        <capsuleGeometry args={[BROW.radius, BROW.length, 8, 16]} />
      </mesh>
    </>
  );
}
