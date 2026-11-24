"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression, EXPR } from "./santaExpressions";
import { overlayStore } from "@/stores/overlayStore";

const BROW = {
  color:  "#ffffff",
  radius: 0.0220,
  length: 0.0730,
  x:      0.0900,
  y:      0.40,
  z:      0.26,
  tiltZ:  0.16,
  gap:    0.06,
};

const BROW_HALF = BROW.length / 2; // 튜브 절반 길이 (끝점 위치)

function buildBrowGeom(r: number, curve: number): THREE.TubeGeometry {
  const N = 24;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = -BROW_HALF + t * BROW.length;
    // 포물선 아치: 양 끝 y=0, 가운데 y=curve
    const y = curve * (1 - Math.pow(2 * t - 1, 2));
    pts.push(new THREE.Vector3(x, y, 0));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N * 2, r, 8, false);
}

type Anim = { tiltZL: number; tiltZR: number; gap: number; y: number; curve: number };

export function SantaBrows({
  expression,
  faceX,
}: {
  expression: Expression;
  faceX: number;
}) {
  const { browY, browZ, browTiltZ, browGap, browAsym, browCurve } = useControls("눈썹", {
    browY:     { value: BROW.y,     min: 0.30,  max: 0.70,  step: 0.005 },
    browZ:     { value: BROW.z,     min: 0.20,  max: 0.40,  step: 0.005 },
    browTiltZ: { value: BROW.tiltZ, min: -0.5,  max: 0.5,   step: 0.01  },
    browGap:   { value: BROW.gap,   min: -0.05, max: 0.15,  step: 0.005 },
    browAsym:  { value: 1.0,        min: -2.0,  max: 2.0,   step: 0.05,  label: "비대칭 강도" },
    browCurve: { value: 0,          min: -0.05, max: 0.05,  step: 0.002, label: "기본 휨" },
  });

  // 표정별 델타값 저장소 (leva 조정 사항 유지)
  type BrowDelta = { dBrowTiltZ: number; dBrowGap: number; dBrowY: number; dBrowCurve: number };
  const exprDeltasRef = useRef<Record<Expression, BrowDelta>>({
    idle:  { dBrowTiltZ: EXPR.idle.dBrowTiltZ,  dBrowGap: EXPR.idle.dBrowGap,  dBrowY: EXPR.idle.dBrowY,  dBrowCurve: EXPR.idle.dBrowCurve  },
    pull1: { dBrowTiltZ: EXPR.pull1.dBrowTiltZ, dBrowGap: EXPR.pull1.dBrowGap, dBrowY: EXPR.pull1.dBrowY, dBrowCurve: EXPR.pull1.dBrowCurve },
    happy: { dBrowTiltZ: EXPR.happy.dBrowTiltZ, dBrowGap: EXPR.happy.dBrowGap, dBrowY: EXPR.happy.dBrowY, dBrowCurve: EXPR.happy.dBrowCurve },
    sad:   { dBrowTiltZ: EXPR.sad.dBrowTiltZ,   dBrowGap: EXPR.sad.dBrowGap,   dBrowY: EXPR.sad.dBrowY,   dBrowCurve: EXPR.sad.dBrowCurve   },
  });

  const [exprBrow, setExprBrow] = useControls("현재 표정 조정", () => ({
    dBrowTiltZ:  { value: EXPR.idle.dBrowTiltZ,  min: -0.6,  max: 0.6,  step: 0.01,  label: "눈썹 기울기" },
    dBrowGap:    { value: EXPR.idle.dBrowGap,    min: -0.1,  max: 0.2,  step: 0.005, label: "눈썹 간격" },
    dBrowY:      { value: EXPR.idle.dBrowY,      min: -0.2,  max: 0.2,  step: 0.005, label: "눈썹 높이" },
    dBrowCurve:  { value: EXPR.idle.dBrowCurve,  min: -0.05, max: 0.05, step: 0.002, label: "눈썹 휨" },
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

  const anim = useRef<Anim>({
    tiltZL: BROW.tiltZ + EXPR.idle.dBrowTiltZ,
    tiltZR: BROW.tiltZ + EXPR.idle.dBrowTiltZ,
    gap:    BROW.gap   + EXPR.idle.dBrowGap,
    y:      BROW.y     + EXPR.idle.dBrowY,
    curve:  EXPR.idle.dBrowCurve,
  });

  // 곡선 튜브 지오메트리 (양쪽 공유)
  const browGeomRef  = useRef<THREE.TubeGeometry>(buildBrowGeom(BROW.radius, 0));
  const prevCurveRef = useRef(0);
  const leftRef      = useRef<THREE.Group>(null);
  const rightRef     = useRef<THREE.Group>(null);
  const leftTubeRef  = useRef<THREE.Mesh>(null);
  const rightTubeRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    const { pullTension, pullMaxIntensity } = overlayStore.get();

    // pull1: tension에 따라 idle → pull1(leva 조정값) 보간
    let dTiltZ: number, dGap: number, dY: number, dCurve: number, asymDelta: number;
    if (expression === "pull1") {
      const tension = pullTension * pullMaxIntensity;
      const idleD = exprDeltasRef.current.idle;
      dTiltZ    = idleD.dBrowTiltZ + (exprBrow.dBrowTiltZ - idleD.dBrowTiltZ) * tension;
      dGap      = idleD.dBrowGap   + (exprBrow.dBrowGap   - idleD.dBrowGap)   * tension;
      dY        = idleD.dBrowY     + (exprBrow.dBrowY     - idleD.dBrowY)     * tension;
      dCurve    = idleD.dBrowCurve + (exprBrow.dBrowCurve - idleD.dBrowCurve) * tension;
      asymDelta = EXPR.pull1.browAsymDelta * tension * browAsym;
    } else {
      dTiltZ    = exprBrow.dBrowTiltZ;
      dGap      = exprBrow.dBrowGap;
      dY        = exprBrow.dBrowY;
      dCurve    = exprBrow.dBrowCurve;
      asymDelta = EXPR[expression].browAsymDelta * browAsym;
    }

    const baseTiltZ    = browTiltZ + dTiltZ;
    const targetTiltZL = baseTiltZ + asymDelta;
    const targetTiltZR = baseTiltZ - asymDelta;
    const targetGap    = browGap  + dGap;
    const targetY      = browY    + dY;
    const targetCurve  = browCurve + dCurve;

    const k = 1 - Math.exp(-15 * delta);
    const a = anim.current;
    a.tiltZL += (targetTiltZL - a.tiltZL) * k;
    a.tiltZR += (targetTiltZR - a.tiltZR) * k;
    a.gap    += (targetGap    - a.gap)    * k;
    a.y      += (targetY      - a.y)      * k;
    a.curve  += (targetCurve  - a.curve)  * k;

    if (leftRef.current) {
      leftRef.current.position.x = faceX - BROW.x - a.gap;
      leftRef.current.position.y = a.y;
      leftRef.current.rotation.z = a.tiltZL;
    }
    if (rightRef.current) {
      rightRef.current.position.x = faceX + BROW.x + a.gap;
      rightRef.current.position.y = a.y;
      rightRef.current.rotation.z = -a.tiltZR;
    }

    // 커브 변화 시 튜브 지오메트리 재생성
    if (Math.abs(a.curve - prevCurveRef.current) > 1e-4) {
      prevCurveRef.current = a.curve;
      const old = browGeomRef.current;
      browGeomRef.current = buildBrowGeom(BROW.radius, a.curve);
      old.dispose();
      if (leftTubeRef.current)  leftTubeRef.current.geometry  = browGeomRef.current;
      if (rightTubeRef.current) rightTubeRef.current.geometry = browGeomRef.current;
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
      <group ref={leftRef} position={[faceX - BROW.x - BROW.gap, BROW.y, browZ]} rotation={[0, 0, BROW.tiltZ]}>
        <mesh ref={leftTubeRef} geometry={browGeomRef.current} material={mat} />
        <mesh position={[-BROW_HALF, 0, 0]} material={mat}>
          <sphereGeometry args={[BROW.radius, 8, 8]} />
        </mesh>
        <mesh position={[BROW_HALF, 0, 0]} material={mat}>
          <sphereGeometry args={[BROW.radius, 8, 8]} />
        </mesh>
      </group>
      <group ref={rightRef} position={[faceX + BROW.x + BROW.gap, BROW.y, browZ]} rotation={[0, 0, -BROW.tiltZ]}>
        <mesh ref={rightTubeRef} geometry={browGeomRef.current} material={mat} />
        <mesh position={[-BROW_HALF, 0, 0]} material={mat}>
          <sphereGeometry args={[BROW.radius, 8, 8]} />
        </mesh>
        <mesh position={[BROW_HALF, 0, 0]} material={mat}>
          <sphereGeometry args={[BROW.radius, 8, 8]} />
        </mesh>
      </group>
    </>
  );
}
