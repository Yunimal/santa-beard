"use client";
import { useMemo } from "react";
import { useGLTF, Center } from "@react-three/drei";
import { useControls } from "leva";
import * as THREE from "three";

useGLTF.preload("/models/santa-head.glb");

// ─── 위치·크기 조정 ──────────────────────────────────────────────────────────
// 좌표계: GLB 원본 1× (Y 0→0.95 / X ±0.5 / Z ±0.363), 렌더 시 ×3 확대
// 렌더 단위로 보려면 각 값 ×3
//   얼굴 앞면 최대 Z ≈ 0.363 (렌더 ≈ 1.09)
//   Center가 Y 중심을 0으로 맞추므로 Y 0.475 = 렌더 세계 Y 0

const FACE = {
  x: -0.07,   // 얼굴 중심 X — 콧대 기준, leva로 미세 조정
};

const BROW = {
  color:   "#ffffff",
  radius:  0.0220,   // 캡슐 두께   (렌더 0.066)
  length:  0.0730,   // 직선 구간   (렌더 0.219)
  x:       0.0900,   // 중심에서 좌우 거리 (렌더 0.270)
  y:       0.48,     // 높이 — 눈 위
  z:       0.26,     // 앞으로 돌출
  tiltZ:   0.16,     // 기울기 (양수 = 바깥쪽 끝이 아래로)
  gap:     0.03,     // 눈썹 사이 추가 간격
};

const MOUTH = {
  color:       "#c87c62",
  tubeRadius:  0.0147,   // 튜브 두께 (렌더 0.044)
  arcWidth:    0.06,     // 좌우 끝점
  arcDepth:    0.03,     // 미소 호 깊이
  segments:    20,
  y:           0.23,     // 높이
  z:           0.3000,   // 앞으로 돌출
};
// ────────────────────────────────────────────────────────────────────────────

export type Expression = "idle" | "frown" | "pain" | "happy";

export function Santa({ expression = "idle" }: { expression?: Expression }) {
  // useControls는 useGLTF(Suspense) 전에 선언
  const {
    faceX,
    browY, browZ, browTiltZ, browGap,
    mouthY, mouthArcWidth, mouthArcDepth,
  } = useControls("얼굴 조정", {
    faceX:         { value: FACE.x,          min: -0.3,  max: 0.3,  step: 0.005 },
    browY:         { value: BROW.y,           min: 0.30,  max: 0.70, step: 0.005 },
    browZ:         { value: BROW.z,           min: 0.20,  max: 0.40, step: 0.005 },
    browTiltZ:     { value: BROW.tiltZ,       min: -0.5,  max: 0.5,  step: 0.01  },
    browGap:       { value: BROW.gap,         min: -0.05, max: 0.15, step: 0.005 },
    mouthY:        { value: MOUTH.y,          min: 0.10,  max: 0.50, step: 0.005 },
    mouthArcWidth: { value: MOUTH.arcWidth,   min: 0.02,  max: 0.15, step: 0.005 },
    mouthArcDepth: { value: MOUTH.arcDepth,   min: 0.00,  max: 0.08, step: 0.002 },
  });

  const { scene } = useGLTF("/models/santa-head.glb");

  const head = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        const old = mesh.material as THREE.MeshStandardMaterial;
        mesh.material = new THREE.MeshPhysicalMaterial({
          map: old.map,
          normalMap: old.normalMap,
          color: old.color,
          roughness: 0.4,
          clearcoat: 0.4,
          clearcoatRoughness: 0.3,
        });
      }
    });
    return c;
  }, [scene]);

  const browMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: BROW.color,
        roughness: 0.4,
        metalness: 0,
        clearcoat: 0.4,
        clearcoatRoughness: 0.3,
      }),
    []
  );

  const mouthMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: MOUTH.color,
        roughness: 0.4,
        metalness: 0,
        clearcoat: 0.4,
        clearcoatRoughness: 0.3,
      }),
    []
  );

  const mouthGeom = useMemo(() => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-mouthArcWidth, 0, 0),
      new THREE.Vector3(0, -mouthArcDepth, 0),
      new THREE.Vector3(mouthArcWidth, 0, 0)
    );
    return new THREE.TubeGeometry(curve, MOUTH.segments, MOUTH.tubeRadius, 8, false);
  }, [mouthArcWidth, mouthArcDepth]);

  return (
    <Center>
      {/* scale×3 그룹 — head + 얼굴 피처 모두 같은 좌표계, Center가 함께 중심 잡음 */}
      <group scale={3}>
        <primitive object={head} />

        {/* 왼쪽 눈썹 */}
        <mesh
          position={[faceX - BROW.x - browGap, browY, browZ]}
          rotation={[0, 0, Math.PI / 2 + browTiltZ]}
          material={browMat}
        >
          <capsuleGeometry args={[BROW.radius, BROW.length, 8, 16]} />
        </mesh>

        {/* 오른쪽 눈썹 */}
        <mesh
          position={[faceX + BROW.x + browGap, browY, browZ]}
          rotation={[0, 0, -(Math.PI / 2 + browTiltZ)]}
          material={browMat}
        >
          <capsuleGeometry args={[BROW.radius, BROW.length, 8, 16]} />
        </mesh>

        {/* 입 */}
        <mesh
          position={[faceX, mouthY, MOUTH.z]}
          geometry={mouthGeom}
          material={mouthMat}
        />
      </group>
    </Center>
  );
}
