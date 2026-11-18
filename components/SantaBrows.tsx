"use client";
import { useMemo, useRef } from "react";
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

  const anim = useRef<Anim>({ tiltZL: BROW.tiltZ, tiltZR: BROW.tiltZ, gap: BROW.gap, y: BROW.y });
  const leftRef  = useRef<THREE.Mesh>(null);
  const rightRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    const e = EXPR[expression];
    const baseTiltZ    = expression === "idle" ? browTiltZ : e.browTiltZ;
    const asymDelta    = e.browAsymDelta * browAsym;
    const targetTiltZL = baseTiltZ + asymDelta;
    const targetTiltZR = baseTiltZ - asymDelta;
    const targetGap    = expression === "idle" ? browGap : e.browGap;
    const targetY      = expression === "idle" ? browY   : e.browY;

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
