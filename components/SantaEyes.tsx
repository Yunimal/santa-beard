"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression, EXPR } from "./santaExpressions";

const EYE = {
  x:         0.110,
  y:         0.390,
  z:         0.290,
  radius:    0.030,
  flatZ:     0.60,
  scaleX:    1.10,
  scaleY:    1.40,
  color:     "#381500",
  size:       0.040,
  lineR:      0.010,
  lineFlatZ:  0.45,
  happyArcW:  0.030,
  happyArcH:  0.030,
};

function buildPainGeomL(size: number, r: number): THREE.TubeGeometry {
  const h = size * 0.6;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-size, h, 0),
    new THREE.Vector3(size, 0, 0),
    new THREE.Vector3(-size, -h, 0),
  ]);
  return new THREE.TubeGeometry(curve, 12, r, 8, false);
}

function buildPainGeomR(size: number, r: number): THREE.TubeGeometry {
  const h = size * 0.6;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(size, h, 0),
    new THREE.Vector3(-size, 0, 0),
    new THREE.Vector3(size, -h, 0),
  ]);
  return new THREE.TubeGeometry(curve, 12, r, 8, false);
}

function buildHappyGeom(arcW: number, arcH: number, r: number): THREE.TubeGeometry {
  const N = 32;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= N; i++) {
    const theta = (i / N) * Math.PI;
    pts.push(new THREE.Vector3(
      Math.cos(Math.PI - theta) * arcW,
      Math.sin(theta) * arcH,
      0,
    ));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, r, 8, false);
}

// 왼쪽 ">": topEnd→topMid→tip→botMid→botEnd CatmullRom (두 팔 모두 +y 방향 볼록)
function buildSquintCurveL(
  size: number, depth: number,
  upperLen: number, lowerLen: number,
  upperBend: number, lowerBend: number,
  armAngle: number, tipRound: number,
  r: number
): THREE.TubeGeometry {
  const tipX = size * depth;
  const cosA = Math.cos(armAngle / 2);
  const sinA = Math.sin(armAngle / 2);
  const tip    = new THREE.Vector3(tipX, 0, 0);
  const topEnd = new THREE.Vector3(tipX - cosA * upperLen * size,  sinA * upperLen * size, 0);
  const botEnd = new THREE.Vector3(tipX - cosA * lowerLen * size, -sinA * lowerLen * size, 0);
  const tpBase = tip.clone().lerp(topEnd, tipRound);
  const topMid = new THREE.Vector3(tpBase.x, tpBase.y + upperBend * size, 0);
  const btBase = tip.clone().lerp(botEnd, tipRound);
  const botMid = new THREE.Vector3(btBase.x, btBase.y + lowerBend * size, 0);
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([topEnd, topMid, tip, botMid, botEnd]), 64, r, 8, false);
}

type Anim = { eyeOpenL: number; eyeOpenR: number; painAlpha: number; happyAlpha: number; squintAlphaL: number };

export function SantaEyes({
  expression,
  faceX,
}: {
  expression: Expression;
  faceX: number;
}) {
  const {
    eyeX, eyeY, eyeZ,
    eyeRadius, eyeFlatZ, eyeScaleX, eyeScaleY, eyeColor,
    eyeSize, lineR, lineFlatZ, eyeAsym, happyArcW, happyArcH,
    squintDepth, upperLen, lowerLen, upperBend, lowerBend, armAngle, tipRound, pull1MinOpen,
  } = useControls("눈", {
    eyeX:      { value: EYE.x,         min: 0.03,  max: 0.25,  step: 0.005, label: "좌우 간격" },
    eyeY:      { value: EYE.y,         min: 0.20,  max: 0.60,  step: 0.005, label: "높이" },
    eyeZ:      { value: EYE.z,         min: 0.20,  max: 0.40,  step: 0.005, label: "튀어나온 정도" },
    eyeRadius: { value: EYE.radius,    min: 0.02,  max: 0.15,  step: 0.002, label: "눈 반지름" },
    eyeFlatZ:  { value: EYE.flatZ,     min: 0.1,   max: 1.0,   step: 0.01,  label: "Z 납작함" },
    eyeScaleX: { value: EYE.scaleX,    min: 0.3,   max: 2.0,   step: 0.05,  label: "가로 비율" },
    eyeScaleY: { value: EYE.scaleY,    min: 0.3,   max: 2.0,   step: 0.05,  label: "세로 비율" },
    eyeColor:  { value: EYE.color,                                            label: "눈 색" },
    eyeSize:    { value: EYE.size,         min: 0.01,  max: 0.10,  step: 0.002, label: "감은 눈 크기" },
    lineR:      { value: EYE.lineR,        min: 0.002, max: 0.020, step: 0.001, label: "튜브 두께" },
    lineFlatZ:  { value: EYE.lineFlatZ,    min: 0.1,   max: 1.0,   step: 0.05,  label: "튜브 납작함" },
    eyeAsym:    { value: 1.0,              min: -2.0,  max: 2.0,   step: 0.05,  label: "비대칭 강도" },
    happyArcW:  { value: EYE.happyArcW, min: 0.01,  max: 0.10,  step: 0.002, label: "happy눈 너비" },
    happyArcH:  { value: EYE.happyArcH, min: 0.005, max: 0.08,  step: 0.002, label: "happy눈 높이" },
    squintDepth:  { value: 1.0,  min: 0.3,  max: 2.0,  step: 0.05,  label: "찡그림 꼭짓점 위치" },
    upperLen:     { value: 1.5,  min: 0.3,  max: 3.0,  step: 0.05,  label: "위팔 길이" },
    lowerLen:     { value: 1.0,  min: 0.3,  max: 3.0,  step: 0.05,  label: "아래팔 길이" },
    upperBend:    { value: 0.4,  min: -1.0, max: 2.0,  step: 0.05,  label: "위팔 휨" },
    lowerBend:    { value: 0.15, min: -1.0, max: 2.0,  step: 0.05,  label: "아래팔 휨" },
    armAngle:     { value: 1.2,  min: 0.2,  max: 2.5,  step: 0.05,  label: "팔 사이 각도" },
    tipRound:     { value: 0.5,  min: 0.1,  max: 0.9,  step: 0.05,  label: "꼭짓점 둥글기" },
    pull1MinOpen: { value: 0.3,  min: 0.05, max: 0.8,  step: 0.05,  label: "pull1 왼쪽 눈 최소 크기" },
  });

  const anim = useRef<Anim>({ eyeOpenL: 1, eyeOpenR: 1, painAlpha: 0, happyAlpha: 0, squintAlphaL: 0 });

  const leftEyeRef    = useRef<THREE.Group>(null);
  const rightEyeRef   = useRef<THREE.Group>(null);
  const leftPainRef   = useRef<THREE.Group>(null);
  const rightPainRef  = useRef<THREE.Group>(null);
  const leftHappyRef  = useRef<THREE.Group>(null);
  const rightHappyRef = useRef<THREE.Group>(null);
  const leftSquintRef  = useRef<THREE.Group>(null);
  const rightSquintRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    const e = EXPR[expression];
    const t = 1 - Math.exp(-15 * delta);
    const a = anim.current;

    const asymDelta = e.eyeAsymDelta * eyeAsym;

    // 오른쪽 눈 / pain / happy: 기존 로직 그대로
    const targetOpenR = 1 - Math.min(1, Math.max(0, e.eyelidClose - asymDelta));
    a.eyeOpenR   += (targetOpenR       - a.eyeOpenR)   * t;
    a.painAlpha  += (e.painEyeAlpha    - a.painAlpha)  * t;
    a.happyAlpha += (e.happyEyeAlpha   - a.happyAlpha) * t;

    // 왼쪽 눈: pull1=최소 크기 보장 타원, pull2=타원 숨기고 squint만
    const rawOpenL = 1 - Math.min(1, Math.max(0, e.eyelidClose + asymDelta));
    const wantSquintL = expression === "pull2";
    const targetEllipseL = wantSquintL ? 0
      : expression === "pull1" ? Math.max(pull1MinOpen, rawOpenL)
      : rawOpenL;
    const targetSquintL = wantSquintL ? 1 : 0;

    // 순차 전환: 줄이는 건 항상 허용, 늘리는 건 상대가 사라진 뒤에만
    if (targetEllipseL < a.eyeOpenL || a.squintAlphaL < 0.05) {
      a.eyeOpenL += (targetEllipseL - a.eyeOpenL) * t;
    }
    if (targetSquintL < a.squintAlphaL || a.eyeOpenL < 0.05) {
      a.squintAlphaL += (targetSquintL - a.squintAlphaL) * t;
    }

    const soL = Math.max(0, a.eyeOpenL);
    const soR = Math.max(0, a.eyeOpenR);
    const sp  = Math.max(0, a.painAlpha);
    const sh  = Math.max(0, a.happyAlpha);
    const sq  = Math.max(0, a.squintAlphaL);

    // 뜬 눈
    if (leftEyeRef.current) {
      leftEyeRef.current.visible = soL > 0.01;
      leftEyeRef.current.position.set(faceX - eyeX, eyeY, eyeZ);
      leftEyeRef.current.scale.set(eyeScaleX, soL * eyeScaleY, eyeFlatZ);
    }
    if (rightEyeRef.current) {
      rightEyeRef.current.visible = soR > 0.01;
      rightEyeRef.current.position.set(faceX + eyeX, eyeY, eyeZ);
      rightEyeRef.current.scale.set(eyeScaleX, soR * eyeScaleY, eyeFlatZ);
    }

    // pain 눈 (> <)
    if (leftPainRef.current) {
      leftPainRef.current.position.set(faceX - eyeX, eyeY, eyeZ);
      leftPainRef.current.scale.set(sp, sp, sp * lineFlatZ);
    }
    if (rightPainRef.current) {
      rightPainRef.current.position.set(faceX + eyeX, eyeY, eyeZ);
      rightPainRef.current.scale.set(sp, sp, sp * lineFlatZ);
    }

    // happy 눈 (∩)
    if (leftHappyRef.current) {
      leftHappyRef.current.position.set(faceX - eyeX, eyeY, eyeZ);
      leftHappyRef.current.scale.set(sh, sh, sh * lineFlatZ);
    }
    if (rightHappyRef.current) {
      rightHappyRef.current.position.set(faceX + eyeX, eyeY, eyeZ);
      rightHappyRef.current.scale.set(sh, sh, sh * lineFlatZ);
    }

    // 왼쪽 squint 눈 (>): pull2에서만
    if (leftSquintRef.current) {
      leftSquintRef.current.visible = sq > 0.01;
      leftSquintRef.current.position.set(faceX - eyeX, eyeY, eyeZ);
      leftSquintRef.current.scale.set(sq, sq, sq * lineFlatZ);
    }
    if (rightSquintRef.current) {
      rightSquintRef.current.visible = false;
    }
  });

  // 뜬 눈과 감은 눈 모두 같은 반짝이 재질
  const eyeMat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: eyeColor, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1,
    }),
    [eyeColor]
  );

  const painGeomL = useMemo(() => buildPainGeomL(eyeSize, lineR), [eyeSize, lineR]);
  const painGeomR = useMemo(() => buildPainGeomR(eyeSize, lineR), [eyeSize, lineR]);
  const happyGeom = useMemo(() => buildHappyGeom(happyArcW, happyArcH, lineR), [happyArcW, happyArcH, lineR]);
  const squintCurveL = useMemo(
    () => buildSquintCurveL(eyeSize, squintDepth, upperLen, lowerLen, upperBend, lowerBend, armAngle, tipRound, lineR),
    [eyeSize, squintDepth, upperLen, lowerLen, upperBend, lowerBend, armAngle, tipRound, lineR]
  );

  return (
    <>
      {/* 왼쪽 뜬 눈 — 반짝이는 진한 갈색 구, 얼굴에 반쯤 박힌 느낌 */}
      <group ref={leftEyeRef} position={[faceX - EYE.x, EYE.y, EYE.z]}>
        <mesh material={eyeMat}>
          <sphereGeometry args={[eyeRadius, 16, 16]} />
        </mesh>
      </group>
      {/* 오른쪽 뜬 눈 */}
      <group ref={rightEyeRef} position={[faceX + EYE.x, EYE.y, EYE.z]}>
        <mesh material={eyeMat}>
          <sphereGeometry args={[eyeRadius, 16, 16]} />
        </mesh>
      </group>

      {/* 왼쪽 pain 눈 (>) — 튜브 + 양끝 구 캡 */}
      <group ref={leftPainRef} position={[faceX - EYE.x, EYE.y, EYE.z]}>
        <mesh geometry={painGeomL} material={eyeMat} />
        <mesh position={[-eyeSize, eyeSize * 0.6, 0]} material={eyeMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
        <mesh position={[-eyeSize, -eyeSize * 0.6, 0]} material={eyeMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
      </group>
      {/* 오른쪽 pain 눈 (<) */}
      <group ref={rightPainRef} position={[faceX + EYE.x, EYE.y, EYE.z]}>
        <mesh geometry={painGeomR} material={eyeMat} />
        <mesh position={[eyeSize, eyeSize * 0.6, 0]} material={eyeMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
        <mesh position={[eyeSize, -eyeSize * 0.6, 0]} material={eyeMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
      </group>

      {/* 왼쪽 happy 눈 (∩) */}
      <group ref={leftHappyRef} position={[faceX - EYE.x, EYE.y, EYE.z]}>
        <mesh geometry={happyGeom} material={eyeMat} />
        <mesh position={[-happyArcW, 0, 0]} material={eyeMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
        <mesh position={[happyArcW, 0, 0]} material={eyeMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
      </group>
      {/* 오른쪽 happy 눈 (∩) */}
      <group ref={rightHappyRef} position={[faceX + EYE.x, EYE.y, EYE.z]}>
        <mesh geometry={happyGeom} material={eyeMat} />
        <mesh position={[-happyArcW, 0, 0]} material={eyeMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
        <mesh position={[happyArcW, 0, 0]} material={eyeMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
      </group>

      {/* 왼쪽 squint 눈 (>) — CatmullRom 5점 + 끝 캡 */}
      <group ref={leftSquintRef} position={[faceX - EYE.x, EYE.y, EYE.z]}>
        <mesh geometry={squintCurveL} material={eyeMat} />
        <mesh position={[
          eyeSize * squintDepth - Math.cos(armAngle / 2) * upperLen * eyeSize,
          Math.sin(armAngle / 2) * upperLen * eyeSize, 0,
        ]} material={eyeMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
        <mesh position={[
          eyeSize * squintDepth - Math.cos(armAngle / 2) * lowerLen * eyeSize,
          -Math.sin(armAngle / 2) * lowerLen * eyeSize, 0,
        ]} material={eyeMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
      </group>
      <group ref={rightSquintRef} />
    </>
  );
}
