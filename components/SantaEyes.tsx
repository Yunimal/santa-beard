"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression, EXPR } from "./santaExpressions";

const EYE = {
  x:         0.090,
  y:         0.400,
  z:         0.286,
  lidRadius: 0.055,   // 눈꺼풀 반구 반지름
  lidFlatZ:  0.35,    // z축 납작함 (0=완전히 납작, 1=구)
  lidColor:  "#e8b09a",
  lineR:     0.007,   // 눈 모양 튜브+캡 반지름
  lineFlatZ: 0.5,     // 눈 모양 z축 납작함
  size:      0.040,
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

function buildHappyGeom(size: number, r: number): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-size, 0, 0),
    new THREE.Vector3(0, size * 0.55, 0),
    new THREE.Vector3(size, 0, 0),
  ]);
  return new THREE.TubeGeometry(curve, 20, r, 8, false);
}

type Anim = { lidClose: number; painAlpha: number; happyAlpha: number };

export function SantaEyes({
  expression,
  faceX,
}: {
  expression: Expression;
  faceX: number;
}) {
  const {
    eyeX, eyeY, eyeZ,
    lidRadius, lidFlatZ, lidColor,
    eyeSize, lineR, lineFlatZ,
  } = useControls("눈꺼풀", {
    eyeX:      { value: EYE.x,         min: 0.03,  max: 0.25,  step: 0.005 },
    eyeY:      { value: EYE.y,         min: 0.20,  max: 0.60,  step: 0.005 },
    eyeZ:      { value: EYE.z,         min: 0.20,  max: 0.40,  step: 0.005 },
    lidRadius: { value: EYE.lidRadius, min: 0.02,  max: 0.15,  step: 0.002, label: "눈꺼풀 반지름" },
    lidFlatZ:  { value: EYE.lidFlatZ,  min: 0.05,  max: 1.0,   step: 0.01,  label: "납작함" },
    lidColor:  { value: EYE.lidColor,                                         label: "피부색" },
    eyeSize:   { value: EYE.size,      min: 0.01,  max: 0.10,  step: 0.002, label: "눈 모양 크기" },
    lineR:     { value: EYE.lineR,     min: 0.002, max: 0.020, step: 0.001, label: "튜브 두께" },
    lineFlatZ: { value: EYE.lineFlatZ, min: 0.1,   max: 1.0,   step: 0.05,  label: "라인 납작함" },
  });

  const anim = useRef<Anim>({ lidClose: 0, painAlpha: 0, happyAlpha: 0 });

  const leftLidRef    = useRef<THREE.Group>(null);
  const rightLidRef   = useRef<THREE.Group>(null);
  const leftPainRef   = useRef<THREE.Group>(null);
  const rightPainRef  = useRef<THREE.Group>(null);
  const leftHappyRef  = useRef<THREE.Group>(null);
  const rightHappyRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    const e = EXPR[expression];
    const t = 1 - Math.exp(-15 * delta);
    const a = anim.current;

    a.lidClose   += (e.eyelidClose   - a.lidClose)   * t;
    a.painAlpha  += (e.painEyeAlpha  - a.painAlpha)  * t;
    a.happyAlpha += (e.happyEyeAlpha - a.happyAlpha) * t;

    const s  = Math.max(0, a.lidClose);
    const sp = Math.max(0, a.painAlpha);
    const sh = Math.max(0, a.happyAlpha);

    // 눈꺼풀: 균등 스케일 0→1, z는 lidFlatZ배 납작
    const lineZ = eyeZ + lidRadius * lidFlatZ + lineR * 0.5;
    if (leftLidRef.current) {
      leftLidRef.current.position.set(faceX - eyeX, eyeY, eyeZ);
      leftLidRef.current.scale.set(s, s, s * lidFlatZ);
    }
    if (rightLidRef.current) {
      rightLidRef.current.position.set(faceX + eyeX, eyeY, eyeZ);
      rightLidRef.current.scale.set(s, s, s * lidFlatZ);
    }

    // pain 눈 선: 균등 스케일 0→1, 눈꺼풀 표면 바로 위
    if (leftPainRef.current) {
      leftPainRef.current.position.set(faceX - eyeX, eyeY, lineZ);
      leftPainRef.current.scale.set(sp, sp, sp * lineFlatZ);
    }
    if (rightPainRef.current) {
      rightPainRef.current.position.set(faceX + eyeX, eyeY, lineZ);
      rightPainRef.current.scale.set(sp, sp, sp * lineFlatZ);
    }

    // happy 눈 선: 균등 스케일 0→1
    if (leftHappyRef.current) {
      leftHappyRef.current.position.set(faceX - eyeX, eyeY, lineZ);
      leftHappyRef.current.scale.set(sh, sh, sh * lineFlatZ);
    }
    if (rightHappyRef.current) {
      rightHappyRef.current.position.set(faceX + eyeX, eyeY, lineZ);
      rightHappyRef.current.scale.set(sh, sh, sh * lineFlatZ);
    }
  });

  const lidMat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: lidColor, roughness: 0.4, clearcoat: 0.4, clearcoatRoughness: 0.3,
    }),
    [lidColor]
  );

  const lineMat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: "#2a1200", roughness: 0.4, clearcoat: 0.3, clearcoatRoughness: 0.3,
    }),
    []
  );

  const painGeomL = useMemo(() => buildPainGeomL(eyeSize, lineR), [eyeSize, lineR]);
  const painGeomR = useMemo(() => buildPainGeomR(eyeSize, lineR), [eyeSize, lineR]);
  const happyGeom = useMemo(() => buildHappyGeom(eyeSize, lineR),  [eyeSize, lineR]);

  return (
    <>
      {/* 왼쪽 눈꺼풀 — 납작한 반구, -X 회전으로 +Z 방향 */}
      <group ref={leftLidRef} position={[faceX - EYE.x, EYE.y, EYE.z]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} material={lidMat}>
          <sphereGeometry args={[lidRadius, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
      </group>
      {/* 오른쪽 눈꺼풀 */}
      <group ref={rightLidRef} position={[faceX + EYE.x, EYE.y, EYE.z]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} material={lidMat}>
          <sphereGeometry args={[lidRadius, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        </mesh>
      </group>

      {/* 왼쪽 pain 눈 (>) — 튜브 + 양끝 구 캡 */}
      <group ref={leftPainRef} position={[faceX - EYE.x, EYE.y, EYE.z]}>
        <mesh geometry={painGeomL} material={lineMat} />
        <mesh position={[-eyeSize, eyeSize * 0.6, 0]} material={lineMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
        <mesh position={[-eyeSize, -eyeSize * 0.6, 0]} material={lineMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
      </group>
      {/* 오른쪽 pain 눈 (<) */}
      <group ref={rightPainRef} position={[faceX + EYE.x, EYE.y, EYE.z]}>
        <mesh geometry={painGeomR} material={lineMat} />
        <mesh position={[eyeSize, eyeSize * 0.6, 0]} material={lineMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
        <mesh position={[eyeSize, -eyeSize * 0.6, 0]} material={lineMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
      </group>

      {/* 왼쪽 happy 눈 (∩) */}
      <group ref={leftHappyRef} position={[faceX - EYE.x, EYE.y, EYE.z]}>
        <mesh geometry={happyGeom} material={lineMat} />
        <mesh position={[-eyeSize, 0, 0]} material={lineMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
        <mesh position={[eyeSize, 0, 0]} material={lineMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
      </group>
      {/* 오른쪽 happy 눈 (∩) */}
      <group ref={rightHappyRef} position={[faceX + EYE.x, EYE.y, EYE.z]}>
        <mesh geometry={happyGeom} material={lineMat} />
        <mesh position={[-eyeSize, 0, 0]} material={lineMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
        <mesh position={[eyeSize, 0, 0]} material={lineMat}>
          <sphereGeometry args={[lineR, 8, 8]} />
        </mesh>
      </group>
    </>
  );
}
