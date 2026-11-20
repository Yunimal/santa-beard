"use client";
import { useMemo, useRef, useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { buildFallingStrandGeo } from "./beardGeometry";
import { generateFloorData, type FloorStrandDatum } from "./floorData";
import { useGameStore } from "@/stores/gameStore";

export const FLOOR_WORLD_Y = -2.2;

const NUM_BUCKETS    = 8;
const MAX_PER_BUCKET = 300;
const MAX_DIM_BUCKET = 60;
const STRAND_SCALE   = 3;

const CURL_LEVELS = Array.from({ length: NUM_BUCKETS }, (_, i) => i / (NUM_BUCKETS - 1));

// ── 모듈 수준 헬퍼 ─────────────────────────────────────────────────────────────

function fillInstancedMesh(
  mesh: THREE.InstancedMesh,
  bucket: FloorStrandDatum[],
  maxCount: number,
) {
  const m4   = new THREE.Matrix4();
  const pos  = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl  = new THREE.Vector3();
  let n = 0;
  for (const d of bucket) {
    if (n >= maxCount) break;
    const s = STRAND_SCALE * (0.8 + d.thickness * 0.4);
    pos.set(d.x, FLOOR_WORLD_Y + d.yOff, d.z);
    quat.setFromEuler(new THREE.Euler(-Math.PI / 2 + d.tiltX, d.rotY, d.tiltZ, "YXZ"));
    scl.setScalar(s);
    m4.compose(pos, quat, scl);
    mesh.setMatrixAt(n, m4);
    n++;
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
}

function makeGlowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0,    "rgba(255, 230, 150, 0.95)");
  grad.addColorStop(0.3,  "rgba(255, 210, 100, 0.55)");
  grad.addColorStop(0.65, "rgba(255, 190,  80, 0.18)");
  grad.addColorStop(1,    "rgba(255, 170,  60, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

const PARTICLE_CHARS = ["소", "원", "☆", "✦", "·", "~", "✿", "♡"];

function makeCharTexture(char: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.filter = "blur(1.5px)";
  ctx.fillStyle = "rgba(255, 240, 180, 0.9)";
  ctx.font = "bold 24px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(char, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

// ── 2단계 글로우 스프라이트 ────────────────────────────────────────────────────

function FloorGlow({ pos }: { pos: THREE.Vector3 }) {
  const ref     = useRef<THREE.Sprite>(null);
  const texture = useMemo(() => makeGlowTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.scale.setScalar(0.55 + 0.18 * Math.sin(t * 1.4));
  });

  return (
    <sprite ref={ref} position={pos.toArray()}>
      <spriteMaterial
        map={texture}
        transparent
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        opacity={0.85}
      />
    </sprite>
  );
}

// ── 웅얼거리는 글자 조각들 ────────────────────────────────────────────────────

function FloorParticles({ pos }: { pos: THREE.Vector3 }) {
  const textures = useMemo(() => PARTICLE_CHARS.map(makeCharTexture), []);
  useEffect(() => () => textures.forEach(t => t.dispose()), [textures]);

  const spriteRefs = useRef<Array<THREE.Sprite | null>>([]);
  const particles  = useMemo(
    () => PARTICLE_CHARS.map((_, i) => ({
      phase: (i / PARTICLE_CHARS.length) * Math.PI * 2,
      rx:    (Math.random() - 0.5) * 0.3,
      rz:    (Math.random() - 0.5) * 0.3,
    })),
    [],
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    particles.forEach((p, i) => {
      const sp = spriteRefs.current[i];
      if (!sp) return;
      const cycle = ((t * 0.35 + p.phase / (Math.PI * 2)) % 1 + 1) % 1;
      sp.position.set(pos.x + p.rx, pos.y + 0.06 + cycle * 0.28, pos.z + p.rz);
      const opacity = cycle < 0.2
        ? (cycle / 0.2) * 0.5
        : cycle > 0.75
          ? ((1 - cycle) / 0.25) * 0.5
          : 0.5;
      (sp.material as THREE.SpriteMaterial).opacity = opacity;
    });
  });

  return (
    <>
      {particles.map((_, i) => (
        <sprite
          key={i}
          ref={el => { spriteRefs.current[i] = el; }}
          scale={[0.09, 0.09, 0.09]}
          position={pos.toArray()}
        >
          <spriteMaterial map={textures[i]} transparent depthWrite={false} opacity={0} />
        </sprite>
      ))}
    </>
  );
}

// ── 화면 좌표 클릭 판정 ───────────────────────────────────────────────────────

function FloorClickDetector({ worldPos }: { worldPos: THREE.Vector3 }) {
  const { camera, gl, size } = useThree();
  const projRef = useRef(new THREE.Vector2());

  useFrame(() => {
    const v = worldPos.clone().project(camera);
    projRef.current.set(
      ((v.x + 1) / 2) * size.width,
      ((1 - v.y) / 2) * size.height,
    );
  });

  useEffect(() => {
    const canvas = gl.domElement;
    const RADIUS = 70;

    const onPointerDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const dx = (e.clientX - rect.left) - projRef.current.x;
      const dy = (e.clientY - rect.top)  - projRef.current.y;
      if (Math.sqrt(dx * dx + dy * dy) <= RADIUS) {
        console.log("선택된 수염 열기");
      }
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    return () => canvas.removeEventListener("pointerdown", onPointerDown);
  }, [gl]);

  return null;
}

// ── 메인 BeardFloor ───────────────────────────────────────────────────────────

export function BeardFloor() {
  const phase              = useGameStore(s => s.phase);
  const setSelectedFloorPos = useGameStore(s => s.setSelectedFloorPos);

  const { floorLenMul, floorThickMul, floorSpread, floorPeakH } = useControls("바닥 수염", {
    floorLenMul:   { value: 1.5,  min: 0.5, max: 4.0,  step: 0.05,  label: "길이 배율" },
    floorThickMul: { value: 0.3,  min: 0.1, max: 2.0,  step: 0.05,  label: "굵기 배율" },
    floorSpread:   { value: 1.35, min: 0.3, max: 3.0,  step: 0.05,  label: "퍼지는 반경" },
    floorPeakH:    { value: 0.06, min: 0,   max: 0.3,  step: 0.005, label: "더미 높이" },
  });

  const geos = useMemo(
    () => CURL_LEVELS.map(c => buildFallingStrandGeo(0.5, c, floorLenMul, floorThickMul)),
    [floorLenMul, floorThickMul],
  );
  useEffect(() => () => { geos.forEach(g => g.dispose()); }, [geos]);

  const normalMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: "#f4efe6", roughness: 0.4, metalness: 0,
    clearcoat: 0.4, clearcoatRoughness: 0.3,
  }), []);

  const dimMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: "#f4efe6", roughness: 0.4, metalness: 0,
    clearcoat: 0.4, clearcoatRoughness: 0.3,
    emissive: new THREE.Color("#e8a050"),
    emissiveIntensity: 0.4,
  }), []);

  const selectedMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: "#f4efe6", roughness: 0.4, metalness: 0,
    clearcoat: 0.4, clearcoatRoughness: 0.3,
    emissive: new THREE.Color("#ffc060"),
    emissiveIntensity: 1.2,
  }), []);

  useEffect(() => () => { normalMat.dispose(); dimMat.dispose(); selectedMat.dispose(); }, [normalMat, dimMat, selectedMat]);

  // 2단계 수염 emissive 맥박
  useFrame(({ clock }) => {
    selectedMat.emissiveIntensity = 1.1 + 0.55 * Math.sin(clock.getElapsedTime() * 1.4);
  });

  // leva 반경·높이 → 바닥 더미 데이터 (변경 시 재생성)
  const floorData = useMemo(
    () => generateFloorData(2000, floorSpread, floorPeakH, floorSpread * floorSpread * 0.89),
    [floorSpread, floorPeakH],
  );

  // floorData → normal / dim / selected 분할
  const { normalBuckets, dimBuckets, selectedDatum, selectedGeoIdx, selectedWorldPos } = useMemo(() => {
    const total    = floorData.length;
    const dimCount = Math.floor(total * 0.1);

    const idx = Array.from({ length: total }, (_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }

    const dimSet = new Set<number>(idx.slice(0, dimCount));
    const selIdx = idx[dimCount];
    const sel    = floorData[selIdx];

    const nBuckets: FloorStrandDatum[][] = Array.from({ length: NUM_BUCKETS }, () => []);
    const dBuckets: FloorStrandDatum[][] = Array.from({ length: NUM_BUCKETS }, () => []);

    for (let i = 0; i < total; i++) {
      if (i === selIdx) continue;
      const d  = floorData[i];
      const bi = Math.min(NUM_BUCKETS - 1, Math.floor(d.curl * NUM_BUCKETS));
      (dimSet.has(i) ? dBuckets : nBuckets)[bi].push(d);
    }

    const selWorldPos = new THREE.Vector3(sel.x, FLOOR_WORLD_Y + sel.yOff, sel.z);
    const selGeoIdx   = Math.min(NUM_BUCKETS - 1, Math.floor(sel.curl * NUM_BUCKETS));

    return {
      normalBuckets:    nBuckets,
      dimBuckets:       dBuckets,
      selectedDatum:    sel,
      selectedGeoIdx:   selGeoIdx,
      selectedWorldPos: selWorldPos,
    };
  }, [floorData]);

  // floor 단계 진입 시 선택 위치를 store에 저장 → 카메라 넛지용
  useEffect(() => {
    if (phase === "floor") {
      setSelectedFloorPos([selectedWorldPos.x, selectedWorldPos.y, selectedWorldPos.z]);
    }
  }, [phase, selectedWorldPos, setSelectedFloorPos]);

  const normalMeshRefs  = useRef<Array<THREE.InstancedMesh | null>>(Array(NUM_BUCKETS).fill(null));
  const dimMeshRefs     = useRef<Array<THREE.InstancedMesh | null>>(Array(NUM_BUCKETS).fill(null));
  const selectedMeshRef = useRef<THREE.InstancedMesh | null>(null);

  // 지오메트리 or 선택 인덱스 변경 시 InstancedMesh 지오메트리 교체
  useEffect(() => {
    normalMeshRefs.current.forEach((mesh, i) => { if (mesh) mesh.geometry = geos[i]; });
    dimMeshRefs.current.forEach(   (mesh, i) => { if (mesh) mesh.geometry = geos[i]; });
    if (selectedMeshRef.current) selectedMeshRef.current.geometry = geos[selectedGeoIdx];
  }, [geos, selectedGeoIdx]);

  useEffect(() => {
    normalBuckets.forEach((bucket, bi) => {
      const mesh = normalMeshRefs.current[bi];
      if (mesh) fillInstancedMesh(mesh, bucket, MAX_PER_BUCKET);
    });
  }, [normalBuckets]);

  useEffect(() => {
    dimBuckets.forEach((bucket, bi) => {
      const mesh = dimMeshRefs.current[bi];
      if (mesh) fillInstancedMesh(mesh, bucket, MAX_DIM_BUCKET);
    });
  }, [dimBuckets]);

  useEffect(() => {
    const mesh = selectedMeshRef.current;
    if (!mesh) return;
    const d   = selectedDatum;
    const m4  = new THREE.Matrix4();
    const s   = STRAND_SCALE * (0.8 + d.thickness * 0.4);
    const pos = new THREE.Vector3(d.x, FLOOR_WORLD_Y + d.yOff, d.z);
    const quat = new THREE.Quaternion();
    quat.setFromEuler(new THREE.Euler(-Math.PI / 2 + d.tiltX, d.rotY, d.tiltZ, "YXZ"));
    m4.compose(pos, quat, new THREE.Vector3(s, s, s));
    mesh.setMatrixAt(0, m4);
    mesh.count = 1;
    mesh.instanceMatrix.needsUpdate = true;
  }, [selectedDatum]);

  return (
    <group>
      {/* 일반 수염 */}
      {geos.map((geo, i) => (
        <instancedMesh
          key={`n${i}`}
          ref={el => { normalMeshRefs.current[i] = el; }}
          args={[geo, normalMat, MAX_PER_BUCKET]}
          raycast={() => null}
        />
      ))}
      {/* 1단계: 살짝 빛나는 수염 (10%) */}
      {geos.map((geo, i) => (
        <instancedMesh
          key={`d${i}`}
          ref={el => { dimMeshRefs.current[i] = el; }}
          args={[geo, dimMat, MAX_DIM_BUCKET]}
          raycast={() => null}
        />
      ))}
      {/* 2단계: 선택된 수염 */}
      <instancedMesh
        ref={el => { selectedMeshRef.current = el; }}
        args={[geos[selectedGeoIdx], selectedMat, 1]}
        raycast={() => null}
      />
      {/* floor 단계에서만 글로우 · 파티클 · 클릭 판정 활성화 */}
      {phase === "floor" && (
        <>
          <FloorGlow pos={selectedWorldPos} />
          <FloorParticles pos={selectedWorldPos} />
          <FloorClickDetector worldPos={selectedWorldPos} />
        </>
      )}
    </group>
  );
}
