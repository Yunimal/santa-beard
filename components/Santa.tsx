"use client";
import { useMemo, useRef } from "react";
import { useGLTF, Center } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";

useGLTF.preload("/models/santa-head.glb");

// ─── 위치·크기 조정 ──────────────────────────────────────────────────────────
// 좌표계: GLB 원본 1× (Y 0→0.95 / X ±0.5 / Z ±0.363), 렌더 시 ×3 확대
const FACE = { x: -0.07 };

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

const MOUTH = {
  color:      "#c87c62",
  tubeRadius: 0.0147,
  segments:   20,
  arcWidth:   0.06,
  arcDepth:   0.03,
  y:          0.23,
  z:          0.3000,
};
// ────────────────────────────────────────────────────────────────────────────

// ─── 표정별 목표값 (model 1× 좌표) ──────────────────────────────────────────
// cy1·cy2: 미소 호 좌/우 중앙 제어점 Y (음수 = 위로 올라감 = 웃음)
type ExprTarget = {
  browTiltZ: number; browGap: number; browY: number;
  mouthCy1: number; mouthCy2: number; mouthWidth: number; mouthY: number;
};

const EXPR: Record<string, ExprTarget> = {
  idle: {                      // ← idle은 useFrame 안에서 leva 값으로 덮어씀
    browTiltZ: 0.16, browGap: 0.03, browY: 0.48,
    mouthCy1: -0.03, mouthCy2: -0.03, mouthWidth: 0.06, mouthY: 0.23,
  },
  frown: {                     // 눈썹 안쪽 아래로, 입 일자
    browTiltZ: -0.25, browGap: -0.01, browY: 0.46,
    mouthCy1:  0.000, mouthCy2:  0.000, mouthWidth: 0.055, mouthY: 0.23,
  },
  pain: {                      // 팔(八)자 눈썹, 물결 입
    browTiltZ:  0.38, browGap:  0.04, browY: 0.50,
    mouthCy1:  0.025, mouthCy2: -0.025, mouthWidth: 0.070, mouthY: 0.235,
  },
  happy: {                     // 눈썹 올라감, 활짝 웃음
    browTiltZ:  0.08, browGap:  0.00, browY: 0.53,
    mouthCy1: -0.070, mouthCy2: -0.070, mouthWidth: 0.090, mouthY: 0.22,
  },
};
// ────────────────────────────────────────────────────────────────────────────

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

export type Expression = "idle" | "frown" | "pain" | "happy";

export function Santa({ expression = "idle" }: { expression?: Expression }) {
  // useControls는 useGLTF(Suspense) 전에 선언
  const {
    faceX,
    browY, browZ, browTiltZ, browGap,
    mouthY, mouthArcWidth, mouthArcDepth,
  } = useControls("얼굴 조정", {
    faceX:         { value: FACE.x,        min: -0.3,  max: 0.3,  step: 0.005 },
    browY:         { value: BROW.y,         min: 0.30,  max: 0.70, step: 0.005 },
    browZ:         { value: BROW.z,         min: 0.20,  max: 0.40, step: 0.005 },
    browTiltZ:     { value: BROW.tiltZ,     min: -0.5,  max: 0.5,  step: 0.01  },
    browGap:       { value: BROW.gap,       min: -0.05, max: 0.15, step: 0.005 },
    mouthY:        { value: MOUTH.y,        min: 0.10,  max: 0.50, step: 0.005 },
    mouthArcWidth: { value: MOUTH.arcWidth, min: 0.02,  max: 0.15, step: 0.005 },
    mouthArcDepth: { value: MOUTH.arcDepth, min: 0.00,  max: 0.08, step: 0.002 },
  });

  const { scene } = useGLTF("/models/santa-head.glb");

  // 현재 lerp 중인 값 (매 프레임 업데이트)
  const anim = useRef<ExprTarget>({
    browTiltZ:  BROW.tiltZ,
    browGap:    BROW.gap,
    browY:      BROW.y,
    mouthCy1:  -MOUTH.arcDepth,
    mouthCy2:  -MOUTH.arcDepth,
    mouthWidth: MOUTH.arcWidth,
    mouthY:     MOUTH.y,
  });

  // 직전 입 geometry 파라미터 — 변화 없으면 재생성 안 함
  const prevMouth = useRef({ width: MOUTH.arcWidth, cy1: -MOUTH.arcDepth, cy2: -MOUTH.arcDepth });

  const leftBrowRef  = useRef<THREE.Mesh>(null);
  const rightBrowRef = useRef<THREE.Mesh>(null);
  const mouthMeshRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    // idle은 leva 값을 목표로, 나머지는 EXPR 고정값
    const target: ExprTarget =
      expression === "idle"
        ? {
            browTiltZ: browTiltZ, browGap: browGap, browY: browY,
            mouthCy1: -mouthArcDepth, mouthCy2: -mouthArcDepth,
            mouthWidth: mouthArcWidth, mouthY: mouthY,
          }
        : EXPR[expression];

    // 0.2초에 95% 도달: speed = -ln(0.05) / 0.2 ≈ 15
    const t = 1 - Math.exp(-15 * delta);
    const a = anim.current;

    a.browTiltZ  += (target.browTiltZ  - a.browTiltZ)  * t;
    a.browGap    += (target.browGap    - a.browGap)    * t;
    a.browY      += (target.browY      - a.browY)      * t;
    a.mouthCy1   += (target.mouthCy1   - a.mouthCy1)   * t;
    a.mouthCy2   += (target.mouthCy2   - a.mouthCy2)   * t;
    a.mouthWidth += (target.mouthWidth - a.mouthWidth) * t;
    a.mouthY     += (target.mouthY     - a.mouthY)     * t;

    // 눈썹 위치·회전
    if (leftBrowRef.current) {
      leftBrowRef.current.position.x = faceX - BROW.x - a.browGap;
      leftBrowRef.current.position.y = a.browY;
      leftBrowRef.current.rotation.z = Math.PI / 2 + a.browTiltZ;
    }
    if (rightBrowRef.current) {
      rightBrowRef.current.position.x = faceX + BROW.x + a.browGap;
      rightBrowRef.current.position.y = a.browY;
      rightBrowRef.current.rotation.z = -(Math.PI / 2 + a.browTiltZ);
    }

    // 입 geometry — 값이 충분히 바뀔 때만 재생성
    if (mouthMeshRef.current) {
      mouthMeshRef.current.position.x = faceX;
      mouthMeshRef.current.position.y = a.mouthY;

      const p = prevMouth.current;
      if (
        Math.abs(a.mouthWidth - p.width) > 5e-5 ||
        Math.abs(a.mouthCy1   - p.cy1)   > 5e-5 ||
        Math.abs(a.mouthCy2   - p.cy2)   > 5e-5
      ) {
        p.width = a.mouthWidth;
        p.cy1   = a.mouthCy1;
        p.cy2   = a.mouthCy2;
        const old = mouthMeshRef.current.geometry;
        mouthMeshRef.current.geometry = buildMouthGeom(a.mouthWidth, a.mouthCy1, a.mouthCy2);
        old.dispose();
      }
    }
  });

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
    () => new THREE.MeshPhysicalMaterial({
      color: BROW.color, roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
    }),
    []
  );

  const mouthMat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: MOUTH.color, roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
    }),
    []
  );

  // 초기 입 geometry (이후 useFrame이 교체)
  const initMouthGeom = useMemo(
    () => buildMouthGeom(MOUTH.arcWidth, -MOUTH.arcDepth, -MOUTH.arcDepth),
    []
  );

  return (
    <Center>
      <group scale={3}>
        <primitive object={head} />

        {/* 왼쪽 눈썹 — useFrame이 position.xy · rotation.z 제어 */}
        <mesh
          ref={leftBrowRef}
          position={[FACE.x - BROW.x - BROW.gap, BROW.y, browZ]}
          rotation={[0, 0, Math.PI / 2 + BROW.tiltZ]}
          material={browMat}
        >
          <capsuleGeometry args={[BROW.radius, BROW.length, 8, 16]} />
        </mesh>

        {/* 오른쪽 눈썹 */}
        <mesh
          ref={rightBrowRef}
          position={[FACE.x + BROW.x + BROW.gap, BROW.y, browZ]}
          rotation={[0, 0, -(Math.PI / 2 + BROW.tiltZ)]}
          material={browMat}
        >
          <capsuleGeometry args={[BROW.radius, BROW.length, 8, 16]} />
        </mesh>

        {/* 입 — useFrame이 position.xy · geometry 제어 */}
        <mesh
          ref={mouthMeshRef}
          position={[FACE.x, MOUTH.y, MOUTH.z]}
          geometry={initMouthGeom}
          material={mouthMat}
        />
      </group>
    </Center>
  );
}
