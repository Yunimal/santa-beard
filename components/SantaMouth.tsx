"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression, EXPR } from "./santaExpressions";
import { overlayStore } from "@/stores/overlayStore";

const MOUTH = {
  color:       "#c87c62",
  tubeRadius:  0.0147,
  segments:    64,
  width:       0.07,
  // 5점 기본 높이 (idle 기준)
  yLeft:       0.000,
  yLeftPeak:  -0.025,
  yCenter:    -0.030,
  yRightPeak: -0.025,
  yRight:      0.000,
  y:           0.24,
  z:           0.30,
};

function buildMouthGeom(
  width: number,
  yL: number, yLP: number, yC: number, yRP: number, yR: number,
): THREE.TubeGeometry {
  const half = width / 2;
  const curve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-width, yL,  0),
      new THREE.Vector3(-half,  yLP, 0),
      new THREE.Vector3(0,      yC,  0),
      new THREE.Vector3(half,   yRP, 0),
      new THREE.Vector3(width,  yR,  0),
    ],
    false,
    "centripetal",
  );
  return new THREE.TubeGeometry(curve, MOUTH.segments, MOUTH.tubeRadius, 8, false);
}

type AnimState = {
  yL: number; yLP: number; yC: number; yRP: number; yR: number;
  width: number; posY: number;
};

type MouthDelta = {
  dMouthYLeft: number; dMouthYLeftPeak: number; dMouthYCenter: number;
  dMouthYRightPeak: number; dMouthYRight: number;
  dMouthWidth: number; dMouthY: number;
};

export function SantaMouth({
  expression,
  faceX,
}: {
  expression: Expression;
  faceX: number;
}) {
  const {
    mouthY, mouthWidth,
    mouthYLeft, mouthYLeftPeak, mouthYCenter, mouthYRightPeak, mouthYRight,
  } = useControls("입", {
    mouthY:          { value: MOUTH.y,         min: 0.10,  max: 0.50, step: 0.005 },
    mouthWidth:      { value: MOUTH.width,      min: 0.02,  max: 0.15, step: 0.005, label: "입 너비" },
    mouthYLeft:      { value: MOUTH.yLeft,      min: -0.05, max: 0.05, step: 0.002, label: "왼쪽 끝 높이" },
    mouthYLeftPeak:  { value: MOUTH.yLeftPeak,  min: -0.05, max: 0.05, step: 0.002, label: "왼쪽 봉우리" },
    mouthYCenter:    { value: MOUTH.yCenter,    min: -0.05, max: 0.05, step: 0.002, label: "가운데" },
    mouthYRightPeak: { value: MOUTH.yRightPeak, min: -0.05, max: 0.05, step: 0.002, label: "오른쪽 봉우리" },
    mouthYRight:     { value: MOUTH.yRight,     min: -0.05, max: 0.05, step: 0.002, label: "오른쪽 끝 높이" },
  });

  const exprDeltasRef = useRef<Record<Expression, MouthDelta>>({
    idle:  { dMouthYLeft: EXPR.idle.dMouthYLeft,  dMouthYLeftPeak: EXPR.idle.dMouthYLeftPeak,  dMouthYCenter: EXPR.idle.dMouthYCenter,  dMouthYRightPeak: EXPR.idle.dMouthYRightPeak,  dMouthYRight: EXPR.idle.dMouthYRight,  dMouthWidth: EXPR.idle.dMouthWidth,  dMouthY: EXPR.idle.dMouthY  },
    pull1: { dMouthYLeft: EXPR.pull1.dMouthYLeft, dMouthYLeftPeak: EXPR.pull1.dMouthYLeftPeak, dMouthYCenter: EXPR.pull1.dMouthYCenter, dMouthYRightPeak: EXPR.pull1.dMouthYRightPeak, dMouthYRight: EXPR.pull1.dMouthYRight, dMouthWidth: EXPR.pull1.dMouthWidth, dMouthY: EXPR.pull1.dMouthY },
    happy: { dMouthYLeft: EXPR.happy.dMouthYLeft, dMouthYLeftPeak: EXPR.happy.dMouthYLeftPeak, dMouthYCenter: EXPR.happy.dMouthYCenter, dMouthYRightPeak: EXPR.happy.dMouthYRightPeak, dMouthYRight: EXPR.happy.dMouthYRight, dMouthWidth: EXPR.happy.dMouthWidth, dMouthY: EXPR.happy.dMouthY },
    sad:   { dMouthYLeft: EXPR.sad.dMouthYLeft,   dMouthYLeftPeak: EXPR.sad.dMouthYLeftPeak,   dMouthYCenter: EXPR.sad.dMouthYCenter,   dMouthYRightPeak: EXPR.sad.dMouthYRightPeak,   dMouthYRight: EXPR.sad.dMouthYRight,   dMouthWidth: EXPR.sad.dMouthWidth,   dMouthY: EXPR.sad.dMouthY   },
  });

  const [exprMouth, setExprMouth] = useControls("현재 표정 조정", () => ({
    dMouthYLeft:      { value: EXPR.idle.dMouthYLeft,      min: -0.1, max: 0.1,  step: 0.002, label: "입 왼쪽 끝" },
    dMouthYLeftPeak:  { value: EXPR.idle.dMouthYLeftPeak,  min: -0.1, max: 0.1,  step: 0.002, label: "입 왼쪽 봉우리" },
    dMouthYCenter:    { value: EXPR.idle.dMouthYCenter,    min: -0.1, max: 0.1,  step: 0.002, label: "입 가운데" },
    dMouthYRightPeak: { value: EXPR.idle.dMouthYRightPeak, min: -0.1, max: 0.1,  step: 0.002, label: "입 오른쪽 봉우리" },
    dMouthYRight:     { value: EXPR.idle.dMouthYRight,     min: -0.1, max: 0.1,  step: 0.002, label: "입 오른쪽 끝" },
    dMouthWidth:      { value: EXPR.idle.dMouthWidth,      min: -0.05, max: 0.1, step: 0.002, label: "입 너비" },
    dMouthY:          { value: EXPR.idle.dMouthY,          min: -0.1, max: 0.1,  step: 0.002, label: "입 높이" },
  }));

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

  const anim = useRef<AnimState>({
    yL: MOUTH.yLeft, yLP: MOUTH.yLeftPeak, yC: MOUTH.yCenter,
    yRP: MOUTH.yRightPeak, yR: MOUTH.yRight,
    width: MOUTH.width, posY: MOUTH.y,
  });

  const prevShape = useRef({
    yL: MOUTH.yLeft, yLP: MOUTH.yLeftPeak, yC: MOUTH.yCenter,
    yRP: MOUTH.yRightPeak, yR: MOUTH.yRight, width: MOUTH.width,
  });

  const groupRef    = useRef<THREE.Group>(null);
  const tubeRef     = useRef<THREE.Mesh>(null);
  const leftCapRef  = useRef<THREE.Mesh>(null);
  const rightCapRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    const { pullTension, pullMaxIntensity } = overlayStore.get();

    // pull1: tension에 따라 idle → pull1(leva 조정값) 보간
    let dYL: number, dYLP: number, dYC: number, dYRP: number, dYR: number, dW: number, dY: number;
    if (expression === "pull1") {
      const tension = pullTension * pullMaxIntensity;
      const idleD = exprDeltasRef.current.idle;
      dYL  = idleD.dMouthYLeft      + (exprMouth.dMouthYLeft      - idleD.dMouthYLeft)      * tension;
      dYLP = idleD.dMouthYLeftPeak  + (exprMouth.dMouthYLeftPeak  - idleD.dMouthYLeftPeak)  * tension;
      dYC  = idleD.dMouthYCenter    + (exprMouth.dMouthYCenter    - idleD.dMouthYCenter)    * tension;
      dYRP = idleD.dMouthYRightPeak + (exprMouth.dMouthYRightPeak - idleD.dMouthYRightPeak) * tension;
      dYR  = idleD.dMouthYRight     + (exprMouth.dMouthYRight     - idleD.dMouthYRight)     * tension;
      dW   = idleD.dMouthWidth      + (exprMouth.dMouthWidth      - idleD.dMouthWidth)      * tension;
      dY   = idleD.dMouthY          + (exprMouth.dMouthY          - idleD.dMouthY)          * tension;
    } else {
      dYL  = exprMouth.dMouthYLeft;
      dYLP = exprMouth.dMouthYLeftPeak;
      dYC  = exprMouth.dMouthYCenter;
      dYRP = exprMouth.dMouthYRightPeak;
      dYR  = exprMouth.dMouthYRight;
      dW   = exprMouth.dMouthWidth;
      dY   = exprMouth.dMouthY;
    }

    const tYL  = mouthYLeft      + dYL;
    const tYLP = mouthYLeftPeak  + dYLP;
    const tYC  = mouthYCenter    + dYC;
    const tYRP = mouthYRightPeak + dYRP;
    const tYR  = mouthYRight     + dYR;
    const tW   = mouthWidth      + dW;
    const tPY  = mouthY          + dY;

    const k = 1 - Math.exp(-15 * delta);
    const a = anim.current;
    a.yL   += (tYL  - a.yL)    * k;
    a.yLP  += (tYLP - a.yLP)   * k;
    a.yC   += (tYC  - a.yC)    * k;
    a.yRP  += (tYRP - a.yRP)   * k;
    a.yR   += (tYR  - a.yR)    * k;
    a.width+= (tW   - a.width) * k;
    a.posY += (tPY  - a.posY)  * k;

    if (groupRef.current) {
      groupRef.current.position.x = faceX;
      groupRef.current.position.y = a.posY;
    }

    if (leftCapRef.current)  leftCapRef.current.position.set(-a.width, a.yL, 0);
    if (rightCapRef.current) rightCapRef.current.position.set(a.width,  a.yR, 0);

    const p = prevShape.current;
    if (
      Math.abs(a.yL  - p.yL)    > 5e-5 || Math.abs(a.yLP - p.yLP) > 5e-5 ||
      Math.abs(a.yC  - p.yC)    > 5e-5 || Math.abs(a.yRP - p.yRP) > 5e-5 ||
      Math.abs(a.yR  - p.yR)    > 5e-5 || Math.abs(a.width - p.width) > 5e-5
    ) {
      p.yL = a.yL; p.yLP = a.yLP; p.yC = a.yC; p.yRP = a.yRP; p.yR = a.yR; p.width = a.width;
      if (tubeRef.current) {
        const old = tubeRef.current.geometry;
        tubeRef.current.geometry = buildMouthGeom(a.width, a.yL, a.yLP, a.yC, a.yRP, a.yR);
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
    () => buildMouthGeom(MOUTH.width, MOUTH.yLeft, MOUTH.yLeftPeak, MOUTH.yCenter, MOUTH.yRightPeak, MOUTH.yRight),
    []
  );

  return (
    <group ref={groupRef} position={[faceX, MOUTH.y, MOUTH.z]}>
      <mesh ref={tubeRef} geometry={initGeom} material={mat} />
      <mesh ref={leftCapRef} position={[-MOUTH.width, MOUTH.yLeft, 0]} material={mat}>
        <sphereGeometry args={[MOUTH.tubeRadius, 8, 8]} />
      </mesh>
      <mesh ref={rightCapRef} position={[MOUTH.width, MOUTH.yRight, 0]} material={mat}>
        <sphereGeometry args={[MOUTH.tubeRadius, 8, 8]} />
      </mesh>
    </group>
  );
}
