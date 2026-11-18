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

type Anim = { eyeOpenL: number; eyeOpenR: number; painAlpha: number; happyAlpha: number };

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
  });

  const anim = useRef<Anim>({ eyeOpenL: 1, eyeOpenR: 1, painAlpha: 0, happyAlpha: 0 });

  const leftEyeRef    = useRef<THREE.Group>(null);
  const rightEyeRef   = useRef<THREE.Group>(null);
  const leftPainRef   = useRef<THREE.Group>(null);
  const rightPainRef  = useRef<THREE.Group>(null);
  const leftHappyRef  = useRef<THREE.Group>(null);
  const rightHappyRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    const e = EXPR[expression];
    const t = 1 - Math.exp(-15 * delta);
    const a = anim.current;

    // 비대칭 눈 감김: 왼쪽에 delta를 더하고 오른쪽에서 뺌, [0,1] 클램프
    const asymDelta  = e.eyeAsymDelta * eyeAsym;
    const targetOpenL = 1 - Math.min(1, Math.max(0, e.eyelidClose + asymDelta));
    const targetOpenR = 1 - Math.min(1, Math.max(0, e.eyelidClose - asymDelta));
    a.eyeOpenL   += (targetOpenL    - a.eyeOpenL)   * t;
    a.eyeOpenR   += (targetOpenR    - a.eyeOpenR)   * t;
    a.painAlpha  += (e.painEyeAlpha  - a.painAlpha)  * t;
    a.happyAlpha += (e.happyEyeAlpha - a.happyAlpha) * t;

    const soL = Math.max(0, a.eyeOpenL);
    const soR = Math.max(0, a.eyeOpenR);
    const sp  = Math.max(0, a.painAlpha);
    const sh  = Math.max(0, a.happyAlpha);

    // 뜬 눈: Y축으로만 납작해지며 사라짐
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

    // pain 눈 (> <): 커지며 나타남
    if (leftPainRef.current) {
      leftPainRef.current.position.set(faceX - eyeX, eyeY, eyeZ);
      leftPainRef.current.scale.set(sp, sp, sp * lineFlatZ);
    }
    if (rightPainRef.current) {
      rightPainRef.current.position.set(faceX + eyeX, eyeY, eyeZ);
      rightPainRef.current.scale.set(sp, sp, sp * lineFlatZ);
    }

    // happy 눈 (∩): 커지며 나타남
    if (leftHappyRef.current) {
      leftHappyRef.current.position.set(faceX - eyeX, eyeY, eyeZ);
      leftHappyRef.current.scale.set(sh, sh, sh * lineFlatZ);
    }
    if (rightHappyRef.current) {
      rightHappyRef.current.position.set(faceX + eyeX, eyeY, eyeZ);
      rightHappyRef.current.scale.set(sh, sh, sh * lineFlatZ);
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
    </>
  );
}
