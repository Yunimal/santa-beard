"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression, EXPR } from "./santaExpressions";

const MOUTH = {
  color:      "#c87c62",
  tubeRadius: 0.0147,
  segments:   20,
  arcWidth:   0.06,
  arcDepth:   0.03,
  y:          0.23,
  z:          0.3000,
};

function buildMouthGeom(width: number, cy1: number, cy2: number): THREE.TubeGeometry {
  const half = width / 2;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-width, 0,   0),
    new THREE.Vector3(-half,  cy1, 0),
    new THREE.Vector3( half,  cy2, 0),
    new THREE.Vector3( width, 0,   0),
  ]);
  return new THREE.TubeGeometry(curve, MOUTH.segments, MOUTH.tubeRadius, 8, false);
}

type Anim = { cy1: number; cy2: number; width: number; y: number };

export function SantaMouth({
  expression,
  faceX,
}: {
  expression: Expression;
  faceX: number;
}) {
  const { mouthY, mouthArcWidth, mouthArcDepth } = useControls("입", {
    mouthY:        { value: MOUTH.y,        min: 0.10, max: 0.50, step: 0.005 },
    mouthArcWidth: { value: MOUTH.arcWidth, min: 0.02, max: 0.15, step: 0.005 },
    mouthArcDepth: { value: MOUTH.arcDepth, min: 0.00, max: 0.08, step: 0.002 },
  });

  // 표정별 델타값 저장소 (leva 조정 사항 유지)
  type MouthDelta = { dMouthCy1: number; dMouthCy2: number; dMouthWidth: number; dMouthY: number };
  const exprDeltasRef = useRef<Record<Expression, MouthDelta>>({
    idle:  { dMouthCy1: EXPR.idle.dMouthCy1,  dMouthCy2: EXPR.idle.dMouthCy2,  dMouthWidth: EXPR.idle.dMouthWidth,  dMouthY: EXPR.idle.dMouthY  },
    pull1: { dMouthCy1: EXPR.pull1.dMouthCy1, dMouthCy2: EXPR.pull1.dMouthCy2, dMouthWidth: EXPR.pull1.dMouthWidth, dMouthY: EXPR.pull1.dMouthY },
    pull2: { dMouthCy1: EXPR.pull2.dMouthCy1, dMouthCy2: EXPR.pull2.dMouthCy2, dMouthWidth: EXPR.pull2.dMouthWidth, dMouthY: EXPR.pull2.dMouthY },
    happy: { dMouthCy1: EXPR.happy.dMouthCy1, dMouthCy2: EXPR.happy.dMouthCy2, dMouthWidth: EXPR.happy.dMouthWidth, dMouthY: EXPR.happy.dMouthY },
  });

  const [exprMouth, setExprMouth] = useControls("현재 표정 조정", () => ({
    dMouthCy1:   { value: EXPR.idle.dMouthCy1,   min: -0.1, max: 0.1,  step: 0.002, label: "입 왼쪽 곡선" },
    dMouthCy2:   { value: EXPR.idle.dMouthCy2,   min: -0.1, max: 0.1,  step: 0.002, label: "입 오른쪽 곡선" },
    dMouthWidth: { value: EXPR.idle.dMouthWidth,  min: -0.05, max: 0.1, step: 0.002, label: "입 너비" },
    dMouthY:     { value: EXPR.idle.dMouthY,      min: -0.1, max: 0.1,  step: 0.002, label: "입 높이" },
  }));

  // 표정 전환 시: 현재 델타 저장 → 새 표정 델타 로드
  const prevExprRef    = useRef(expression);
  const latestMouthRef = useRef(exprMouth);
  latestMouthRef.current = exprMouth;

  useEffect(() => {
    const prev = prevExprRef.current;
    if (prev !== expression) {
      exprDeltasRef.current[prev] = { ...latestMouthRef.current };
      setExprMouth(exprDeltasRef.current[expression]);
      prevExprRef.current = expression;
    }
  }, [expression, setExprMouth]);

  const anim = useRef<Anim>({
    cy1:   -MOUTH.arcDepth,
    cy2:   -MOUTH.arcDepth,
    width:  MOUTH.arcWidth,
    y:      MOUTH.y,
  });
  const prevGeom = useRef({
    width: MOUTH.arcWidth,
    cy1:  -MOUTH.arcDepth,
    cy2:  -MOUTH.arcDepth,
  });
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    const targetCy1   = -mouthArcDepth + exprMouth.dMouthCy1;
    const targetCy2   = -mouthArcDepth + exprMouth.dMouthCy2;
    const targetWidth = mouthArcWidth  + exprMouth.dMouthWidth;
    const targetY     = mouthY         + exprMouth.dMouthY;

    const t = 1 - Math.exp(-15 * delta);
    const a = anim.current;
    a.cy1   += (targetCy1   - a.cy1)   * t;
    a.cy2   += (targetCy2   - a.cy2)   * t;
    a.width += (targetWidth - a.width) * t;
    a.y     += (targetY     - a.y)     * t;

    if (meshRef.current) {
      meshRef.current.position.x = faceX;
      meshRef.current.position.y = a.y;

      const p = prevGeom.current;
      if (
        Math.abs(a.width - p.width) > 5e-5 ||
        Math.abs(a.cy1   - p.cy1)   > 5e-5 ||
        Math.abs(a.cy2   - p.cy2)   > 5e-5
      ) {
        p.width = a.width;
        p.cy1   = a.cy1;
        p.cy2   = a.cy2;
        const old = meshRef.current.geometry;
        meshRef.current.geometry = buildMouthGeom(a.width, a.cy1, a.cy2);
        old.dispose();
      }
    }
  });

  const mat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: MOUTH.color, roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
    }),
    []
  );

  const initGeom = useMemo(
    () => buildMouthGeom(MOUTH.arcWidth, -MOUTH.arcDepth, -MOUTH.arcDepth),
    []
  );

  return (
    <mesh
      ref={meshRef}
      position={[faceX, MOUTH.y, MOUTH.z]}
      geometry={initGeom}
      material={mat}
    />
  );
}
