"use client";
import { useMemo, useRef, useEffect } from "react";
import { useGLTF } from "@react-three/drei";
import { useControls, folder } from "leva";
import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";

// ── 얼굴 기준 상수 (group scale=3 좌표계) ────────────────────────────────
const MOUTH_Y   = 0.24;
const MOUTH_CR  = 0.0147;
const MOUTH_BOT = MOUTH_Y - 0.030 - MOUTH_CR; // ≈ 0.195  입 아랫선
const HAT_BRIM  = 0.58;                         // 모자 테두리 아랫선
const BLUSH_X   = 0.21;                         // 볼터치 X ≈ 귀 앞 경계
const MUST_Z    = 0.313;                         // 콧수염 Z
const MAX_INST  = 1600;                          // InstancedMesh 최대 개수 (가닥×2 레이어)

// ── 고정 시드 PRNG (mulberry32) ───────────────────────────────────────────
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = t + Math.imul(t ^ (t >>> 7), 61 | t) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const rng = makeRng(seed);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── 가닥 지오메트리: +Y 방향, 길이 1, 선형 테이퍼, 끝 캡 ─────────────────
function buildStrandGeo(
  rootR: number, tipR: number,
  segments: number, radial: number, curve: number,
): THREE.BufferGeometry {
  const pts = Array.from({ length: segments + 1 }, (_, i) => {
    const t = i / segments;
    return new THREE.Vector3(0, t, curve * t * t);
  });
  const spline = new THREE.CatmullRomCurve3(pts);
  const frames  = spline.computeFrenetFrames(segments, false);
  const sPts    = spline.getSpacedPoints(segments);
  const pos: number[] = [], idx: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const r = rootR + (tipR - rootR) * t;
    const p = sPts[i];
    const N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(
        p.x + r * (ca * N.x + sa * B.x),
        p.y + r * (ca * N.y + sa * B.y),
        p.z + r * (ca * N.z + sa * B.z),
      );
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  // 끝 캡
  const tc = pos.length / 3, tp = sPts[segments];
  pos.push(tp.x, tp.y, tp.z);
  const tr = segments * (radial + 1);
  for (let j = 0; j < radial; j++) idx.push(tr + j, tc, tr + j + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ── 가변 반지름 튜브 (콧수염용: 가운데 두껍고 양끝 가늘게) ─────────────────
function buildTaperedTube(
  curve: THREE.CatmullRomCurve3,
  segments: number, radial: number,
  endR: number, midR: number,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(segments, false);
  const sPts   = curve.getSpacedPoints(segments);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const r = endR + (midR - endR) * Math.sin(t * Math.PI);
    const p = sPts[i], N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(
        p.x + r * (ca * N.x + sa * B.x),
        p.y + r * (ca * N.y + sa * B.y),
        p.z + r * (ca * N.z + sa * B.z),
      );
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ── 공개 타입 ─────────────────────────────────────────────────────────────
export type StrandData = {
  id:   number;
  zone: "jaw" | "sideburn";
  root: THREE.Vector3;
  nrm:  THREE.Vector3; // 표면 법선 (월드 변환 적용)
  dir:  THREE.Vector3; // nrm + 중력 혼합 방향
  len:  number;
};

// ─────────────────────────────────────────────────────────────────────────
export function SantaBeard({
  faceX,
  pulledIds = [],
}: {
  faceX: number;
  pulledIds?: number[];
}) {
  const { scene } = useGLTF("/models/santa-head.glb");

  const {
    beardAmount,
    jawCount, sideburnCount,
    maxLen, minLen, sideburnLen,
    rootR, tipR, strandCurve,
    embedDepth, outerOffset, gravityMix, minSpacing,
    showRoots,
    mustY, mustSpreadX, mustMidR, mustEndR, mustCurlY,
  } = useControls("수염 가닥", {
    beardAmount:   { value: 1.0,  min: 0, max: 1,     step: 0.01,  label: "수염량 (0~1)" },
    jawCount:      { value: 150,  min: 20, max: 400,  step: 10,    label: "턱 가닥 수" },
    sideburnCount: { value: 50,   min: 10, max: 150,  step: 5,     label: "구레나룻 가닥 수 (한쪽)" },
    maxLen:        { value: 0.14, min: 0.04, max: 0.30, step: 0.005, label: "최대 길이 (턱 아래)" },
    minLen:        { value: 0.07, min: 0.02, max: 0.15, step: 0.005, label: "최소 길이 (턱 옆)" },
    sideburnLen:   { value: 0.05, min: 0.01, max: 0.12, step: 0.002, label: "구레나룻 길이" },
    rootR:         { value: 0.012, min: 0.004, max: 0.030, step: 0.001, label: "뿌리 굵기" },
    tipR:          { value: 0.004, min: 0.001, max: 0.012, step: 0.001, label: "끝 굵기" },
    strandCurve:   { value: 0.030, min: 0, max: 0.10, step: 0.002, label: "휨" },
    embedDepth:    { value: 0.008, min: 0, max: 0.03, step: 0.001, label: "박히는 깊이" },
    outerOffset:   { value: 0.015, min: 0, max: 0.06, step: 0.002, label: "바깥 층 뻗기" },
    gravityMix:    { value: 0.45,  min: 0, max: 1,    step: 0.05,  label: "중력 혼합" },
    minSpacing:    { value: 0.040, min: 0.010, max: 0.10, step: 0.005, label: "최소 간격" },
    showRoots:     { value: true,                                        label: "뿌리 점 보기 (디버그)" },
    콧수염: folder({
      mustY:       { value: MOUTH_BOT + MOUTH_CR - 0.004, min: 0.20, max: 0.35, step: 0.002, label: "높이 미세조정" },
      mustSpreadX: { value: 0.085, min: 0.03, max: 0.18, step: 0.005, label: "좌우 길이" },
      mustMidR:    { value: 0.028, min: 0.01, max: 0.06, step: 0.002, label: "가운데 두께" },
      mustEndR:    { value: 0.009, min: 0.002, max: 0.025, step: 0.001, label: "끝 두께" },
      mustCurlY:   { value: 0.022, min: 0, max: 0.08, step: 0.002, label: "끝 말림" },
    }, { collapsed: true }),
  });

  const mat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: "#f4efe6", roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
    }),
    [],
  );

  // ── 1. 표면 샘플링 ─────────────────────────────────────────────────────
  // MeshSurfaceSampler는 메시 로컬 좌표로 뽑음.
  // headMesh.matrixWorld 를 적용하면 → GLB 루트 로컬 = scale=3 그룹 로컬 좌표로 변환됨.
  // (primitive object={head} 는 scale=3 그룹의 직속 자식, 별도 position 없음)
  const sampledPoints = useMemo(() => {
    // 버텍스 수 가장 많은 메시 = 머리 메시
    let headMesh: THREE.Mesh | null = null;
    let maxV = 0;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const c = m.geometry?.attributes?.position?.count ?? 0;
      if (c > maxV) { maxV = c; headMesh = m; }
    });
    if (!headMesh) return [] as { gPos: THREE.Vector3; nrm: THREE.Vector3; zone: "jaw" | "sideburn" }[];

    // GLB 내부 노드 계층의 matrixWorld 계산 (scene이 루트, 마운트 전에도 동작)
    const hm = headMesh as THREE.Mesh; // 위 null 체크로 보장됨
    scene.updateMatrixWorld(true);
    const meshMat  = hm.matrixWorld.clone();
    const normMat  = new THREE.Matrix3().getNormalMatrix(meshMat);

    // 고정 시드로 Math.random 교체 → 새로고침해도 같은 위치
    const rng = makeRng(42);
    const origRandom = Math.random;
    Math.random = rng;
    const sampler = new MeshSurfaceSampler(hm).build();
    const tPos = new THREE.Vector3(), tNrm = new THREE.Vector3();

    type C = { gPos: THREE.Vector3; nrm: THREE.Vector3; zone: "jaw" | "sideburn" };
    const cands: C[] = [];

    for (let i = 0; i < 8000; i++) {
      sampler.sample(tPos, tNrm);

      // 메시 로컬 → scale=3 그룹 로컬 좌표
      const gPos = tPos.clone().applyMatrix4(meshMat);
      const nrm  = tNrm.clone().applyMatrix3(normMat).normalize();

      if (nrm.z < -0.15) continue; // 뒤통수 제외

      const y    = gPos.y;
      const absX = Math.abs(gPos.x);

      // 턱수염 영역: 입 아랫선 아래, 앞면 또는 아랫면
      if (y < MOUTH_BOT && y > MOUTH_BOT - 0.35) {
        if (nrm.z > 0.08 || nrm.y < -0.15 || absX < 0.18) {
          cands.push({ gPos, nrm, zone: "jaw" });
        }
      }
      // 구레나룻 영역: 모자 아래~입 위, 얼굴 옆면
      else if (y >= MOUTH_BOT && y <= HAT_BRIM && absX > BLUSH_X - 0.02) {
        if (Math.abs(nrm.x) > 0.28) {
          cands.push({ gPos, nrm, zone: "sideburn" });
        }
      }
    }
    Math.random = origRandom;

    // 최소 간격 필터 (Poisson-disk 근사)
    const minSq = minSpacing * minSpacing;
    const accepted: C[] = [];
    for (const c of cands) {
      let ok = true;
      for (const a of accepted) {
        if (a.gPos.distanceToSquared(c.gPos) < minSq) { ok = false; break; }
      }
      if (ok) accepted.push(c);
    }
    return accepted;
  }, [scene, minSpacing]);

  // ── 2. 가닥 데이터 생성 ───────────────────────────────────────────────
  const { strandData, shuffleOrder } = useMemo(() => {
    const down   = new THREE.Vector3(0, -1, 0);
    let jawN = 0, sideN = 0;
    const strands: StrandData[] = [];

    for (const { gPos, nrm, zone } of sampledPoints) {
      if (zone === "jaw"      && jawN  >= jawCount)        continue;
      if (zone === "sideburn" && sideN >= sideburnCount * 2) continue;

      const dir = nrm.clone()
        .multiplyScalar(1 - gravityMix)
        .addScaledVector(down, gravityMix)
        .normalize();

      let len: number;
      if (zone === "jaw") {
        const lateralT = Math.min(1, Math.abs(gPos.x) / 0.20);
        len = maxLen - (maxLen - minLen) * lateralT;
        jawN++;
      } else {
        len = sideburnLen;
        sideN++;
      }

      strands.push({ id: strands.length, zone, root: gPos.clone(), nrm: nrm.clone(), dir, len });
    }

    const order = seededShuffle(strands.map((_, i) => i), 1234);
    return { strandData: strands, shuffleOrder: order };
  }, [sampledPoints, jawCount, sideburnCount, maxLen, minLen, sideburnLen, gravityMix]);

  // ── 3. 인스턴스 매트릭스 (내층 + 외층) ───────────────────────────────
  // shuffleOrder 순서로 저장 → instance i = shuffleOrder[i>>1] 번 가닥, i&1 = 레이어
  const sortedMatrices = useMemo(() => {
    const up   = new THREE.Vector3(0, 1, 0);
    const down = new THREE.Vector3(0, -1, 0);
    const result: THREE.Matrix4[] = [];

    for (const si of shuffleOrder) {
      const s = strandData[si];

      // 내층: 표면 안으로 embedDepth만큼 박힘, 중력 혼합
      const innerDir = s.dir.clone(); // 이미 중력 혼합됨
      const innerPos = s.root.clone().addScaledVector(s.dir, -embedDepth);
      const innerQ   = new THREE.Quaternion().setFromUnitVectors(up, innerDir);
      result.push(
        new THREE.Matrix4().compose(
          innerPos, innerQ, new THREE.Vector3(1, s.len, 1),
        ),
      );

      // 외층: 표면에서 outerOffset만큼 나옴, 중력 덜 섞어서 더 뻗음
      const outerDir   = s.nrm.clone()
        .multiplyScalar(1 - gravityMix * 0.5)
        .addScaledVector(down, gravityMix * 0.5)
        .normalize();
      const outerPos   = s.root.clone().addScaledVector(s.nrm, outerOffset);
      const outerQ     = new THREE.Quaternion().setFromUnitVectors(up, outerDir);
      result.push(
        new THREE.Matrix4().compose(
          outerPos, outerQ, new THREE.Vector3(1, s.len, 1),
        ),
      );
    }
    return result;
  }, [strandData, shuffleOrder, embedDepth, outerOffset, gravityMix]);

  // ── 4. InstancedMesh 업데이트 ─────────────────────────────────────────
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const ZERO    = useMemo(() => new THREE.Matrix4().scale(new THREE.Vector3()), []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || sortedMatrices.length === 0) return;

    if (showRoots) {
      // 디버그 모드: 가닥 숨김
      mesh.count = 0;
      return;
    }

    const totalStrands  = shuffleOrder.length;
    const visStrands    = Math.round(totalStrands * beardAmount);
    const visInstances  = visStrands * 2; // 2 layers per strand
    const pulledSet     = new Set(pulledIds);

    for (let i = 0; i < sortedMatrices.length; i++) {
      const si      = shuffleOrder[Math.floor(i / 2)];
      const pulled  = pulledSet.has(strandData[si]?.id ?? -1);
      mesh.setMatrixAt(i, pulled ? ZERO : sortedMatrices[i]);
    }

    mesh.count = Math.min(visInstances, sortedMatrices.length);
    mesh.instanceMatrix.needsUpdate = true;
  }, [sortedMatrices, shuffleOrder, strandData, beardAmount, pulledIds, ZERO, showRoots]);

  // ── 5. 가닥 지오메트리 ────────────────────────────────────────────────
  const strandGeo = useMemo(
    () => buildStrandGeo(rootR, tipR, 8, 6, strandCurve),
    [rootR, tipR, strandCurve],
  );

  // ── 6. 콧수염 ─────────────────────────────────────────────────────────
  const mustScale = Math.min(1, Math.max(0, beardAmount / 0.2));

  const mustGeoL = useMemo(() => {
    const pts = [
      new THREE.Vector3(0,                    0,          0),
      new THREE.Vector3(-mustSpreadX * 0.4,  -0.003,     -0.003),
      new THREE.Vector3(-mustSpreadX * 0.78, -0.010,     -0.012),
      new THREE.Vector3(-mustSpreadX,         mustCurlY, -0.018),
    ];
    return buildTaperedTube(new THREE.CatmullRomCurve3(pts), 24, 8, mustEndR, mustMidR);
  }, [mustSpreadX, mustMidR, mustEndR, mustCurlY]);

  const mustGeoR = useMemo(() => {
    const pts = [
      new THREE.Vector3(0,                   0,          0),
      new THREE.Vector3(mustSpreadX * 0.4,  -0.003,     -0.003),
      new THREE.Vector3(mustSpreadX * 0.78, -0.010,     -0.012),
      new THREE.Vector3(mustSpreadX,         mustCurlY, -0.018),
    ];
    return buildTaperedTube(new THREE.CatmullRomCurve3(pts), 24, 8, mustEndR, mustMidR);
  }, [mustSpreadX, mustMidR, mustEndR, mustCurlY]);

  // ── 디버그: 뿌리 위치에 빨간 구 ─────────────────────────────────────────
  const debugGeo = useMemo(() => new THREE.SphereGeometry(0.01, 6, 6), []);
  const debugMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#ff2222" }),
    [],
  );
  const debugRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = debugRef.current;
    if (!mesh) return;
    if (!showRoots || strandData.length === 0) {
      mesh.count = 0;
      return;
    }
    const id = new THREE.Matrix4();
    for (let i = 0; i < strandData.length; i++) {
      id.setPosition(strandData[i].root);
      mesh.setMatrixAt(i, id);
    }
    mesh.count = strandData.length;
    mesh.instanceMatrix.needsUpdate = true;
  }, [strandData, showRoots]);

  if (beardAmount <= 0 && mustScale <= 0) return null;

  return (
    <group>
      {/* 가닥 수염 (showRoots 중에는 숨김) */}
      <instancedMesh ref={meshRef} args={[strandGeo, mat, MAX_INST]} />

      {/* 디버그: 뿌리 점 */}
      <instancedMesh ref={debugRef} args={[debugGeo, debugMat, Math.max(1, MAX_INST)]} />

      {/* 콧수염 */}
      {mustScale > 0 && (
        <group position={[faceX, mustY, MUST_Z]} scale={mustScale}>
          <mesh geometry={mustGeoL} material={mat} />
          <mesh geometry={mustGeoR} material={mat} />
        </group>
      )}
    </group>
  );
}
