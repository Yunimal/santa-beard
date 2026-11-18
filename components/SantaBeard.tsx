"use client";
import React, { useMemo, useRef, useEffect, useState } from "react";
import { useGLTF, Html } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import type { Expression } from "./santaExpressions";
import { useControls, folder } from "leva";
import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { type RegionData } from "./BeardPainter";

const MOUTH_Y   = 0.24;
const MOUTH_CR  = 0.0147;
const MOUTH_BOT = MOUTH_Y - 0.030 - MOUTH_CR;
const MUST_Z    = 0.313;
// per-layer max: jaw 2500 + sideburn 1000 = 3500 strands max
const MAX_INST  = 4000;

// ── PRNG ──────────────────────────────────────────────────────────────────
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

// ── face 추출 ─────────────────────────────────────────────────────────────
function extractFaces(
  geo: THREE.BufferGeometry,
  faceIndices: Set<number>,
): THREE.BufferGeometry {
  const posAttr   = geo.getAttribute("position") as THREE.BufferAttribute;
  const indexAttr = geo.getIndex();
  const positions: number[] = [];
  for (const fi of faceIndices) {
    let ia: number, ib: number, ic: number;
    if (indexAttr) {
      ia = indexAttr.getX(fi * 3);
      ib = indexAttr.getX(fi * 3 + 1);
      ic = indexAttr.getX(fi * 3 + 2);
    } else { ia = fi * 3; ib = ia + 1; ic = ia + 2; }
    for (const vi of [ia, ib, ic])
      positions.push(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  result.computeVertexNormals();
  return result;
}

// ── 가닥 지오메트리 ───────────────────────────────────────────────────────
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
    const p = sPts[i], N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      pos.push(
        p.x + r * (Math.cos(a) * N.x + Math.sin(a) * B.x),
        p.y + r * (Math.cos(a) * N.y + Math.sin(a) * B.y),
        p.z + r * (Math.cos(a) * N.z + Math.sin(a) * B.z),
      );
    }
  }
  for (let i = 0; i < segments; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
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

// ── 콧수염 튜브 ───────────────────────────────────────────────────────────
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
      pos.push(
        p.x + r * (Math.cos(a) * N.x + Math.sin(a) * B.x),
        p.y + r * (Math.cos(a) * N.y + Math.sin(a) * B.y),
        p.z + r * (Math.cos(a) * N.z + Math.sin(a) * B.z),
      );
    }
  }
  for (let i = 0; i < segments; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ── 타입 ──────────────────────────────────────────────────────────────────
export type StrandData = {
  id:   number;
  zone: "jaw" | "sideburn";
  root: THREE.Vector3;
  nrm:  THREE.Vector3;
  len:  number;
  wbX:  number; // 고정 흔들림 계수 [-1,1]
  wbY:  number;
  tgX:  THREE.Vector3; // 법선 접선 X
  tgY:  THREE.Vector3; // 법선 접선 Y
};

// ── FPS + 가닥 수 표시 (Canvas 내부 컴포넌트) ─────────────────────────────
function PerfDisplay({ strandCount }: { strandCount: number }) {
  const divRef = useRef<HTMLDivElement>(null);
  const f = useRef({ frames: 0, last: 0 });

  useFrame((state) => {
    f.current.frames++;
    const now = state.clock.elapsedTime;
    if (now - f.current.last >= 1.0) {
      const fps = Math.round(f.current.frames / (now - f.current.last));
      f.current.frames = 0;
      f.current.last = now;
      if (divRef.current)
        divRef.current.textContent =
          `${fps} fps  |  가닥 ${strandCount} × 3층 = ${strandCount * 3}`;
    }
  });

  return (
    <Html fullscreen zIndexRange={[100, 0]}>
      <div
        ref={divRef}
        style={{
          position: "fixed", top: 56, left: 16,
          fontFamily: "monospace", fontSize: 11,
          color: "#333", background: "rgba(255,255,255,0.78)",
          padding: "3px 8px", borderRadius: 4, pointerEvents: "none",
        }}
      >
        -- fps  |  가닥 {strandCount} × 3층 = {strandCount * 3}
      </div>
    </Html>
  );
}

// ── 메인 컴포넌트 ─────────────────────────────────────────────────────────
export function SantaBeard({
  faceX,
  pulledIds = [],
  paintMode = false,
  onExpressionChange,
  onGrabbing,
  onPulled,
  headOffsetRef,
}: {
  faceX: number;
  pulledIds?: number[];
  paintMode?: boolean;
  onExpressionChange?: (e: Expression) => void;
  onGrabbing?: (b: boolean) => void;
  onPulled?: (id: number) => void;
  headOffsetRef?: React.MutableRefObject<{ x: number; y: number }>;
}) {
  const { scene } = useGLTF("/models/santa-head.glb");

  const [regionData, setRegionData] = useState<{
    jaw: Set<number>;
    sideburn: Set<number>;
  } | null>(null);

  useEffect(() => {
    fetch("/beard-region.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: RegionData | null) => {
        if (!data) return;
        setRegionData({
          jaw:      new Set(data.jaw ?? []),
          sideburn: new Set(data.sideburn ?? []),
        });
      })
      .catch(() => {});
  }, []);

  const {
    beardAmount, jawCount, sideburnCount,
    maxLen, minLen, sideburnLen,
    rootR, tipR, strandCurve,
    gravityMix, wobbleAmount,
    symMode,
    showRoots, showStats,
    innerLenR, midLenR, outerLenR,
    innerSurfOff, midSurfOff, outerSurfOff,
    innerGravF, midGravF, outerGravF,
    mustY, mustSpreadX, mustMidR, mustEndR, mustCurlY,
  } = useControls("수염 가닥", {
    beardAmount:   { value: 1.0,  min: 0, max: 1,     step: 0.01,  label: "수염량 (0~1)" },
    jawCount:      { value: 2500, min: 50, max: 2500,  step: 50,    label: "턱 가닥 수" },
    sideburnCount: { value: 500,  min: 20, max: 500,   step: 20,    label: "구레나룻 (한쪽)" },
    maxLen:        { value: 0.34, min: 0.08, max: 0.50, step: 0.005, label: "최대 길이 (턱 아래)" },
    minLen:        { value: 0.10, min: 0.03, max: 0.20, step: 0.005, label: "최소 길이 (턱 옆)" },
    sideburnLen:   { value: 0.11, min: 0.02, max: 0.15, step: 0.005, label: "구레나룻 길이" },
    rootR:         { value: 0.010, min: 0.004, max: 0.030, step: 0.001, label: "뿌리 굵기" },
    tipR:          { value: 0.000, min: 0.000, max: 0.010, step: 0.001, label: "끝 굵기" },
    strandCurve:   { value: 0.03,  min: 0, max: 0.20,  step: 0.005, label: "가닥 휨" },
    gravityMix:    { value: 1.00,  min: 0, max: 1,     step: 0.05,  label: "중력 혼합" },
    wobbleAmount:  { value: 0.00,  min: 0, max: 0.25,  step: 0.01,  label: "방향 흔들림" },
    symMode:       { value: false,                                      label: "수염 좌우 대칭 모드" },
    showRoots:     { value: false,                                      label: "뿌리 디버그" },
    showStats:     { value: true,                                       label: "FPS/가닥 수 표시" },
    "3층 구조": folder({
      innerLenR:    { value: 0.54, min: 0.1, max: 1.0,  step: 0.02, label: "안쪽 길이 비율" },
      midLenR:      { value: 0.40, min: 0.1, max: 1.2,  step: 0.02, label: "가운데 길이 비율" },
      outerLenR:    { value: 0.86, min: 0.5, max: 1.50, step: 0.02, label: "바깥 길이 비율" },
      innerSurfOff: { value:  0.000, min: -0.025, max: 0.010, step: 0.001, label: "안쪽 오프셋 (음=파묻힘)" },
      midSurfOff:   { value:  0.010, min: -0.010, max: 0.040, step: 0.001, label: "가운데 오프셋" },
      outerSurfOff: { value:  0.020, min:  0.000, max: 0.080, step: 0.002, label: "바깥 오프셋" },
      innerGravF:   { value: 0.70, min: 0, max: 1.5, step: 0.05, label: "안쪽 중력 배율" },
      midGravF:     { value: 0.65, min: 0, max: 1.5, step: 0.05, label: "가운데 중력 배율" },
      outerGravF:   { value: 0.65, min: 0, max: 1.5, step: 0.05, label: "바깥 중력 배율" },
    }, { collapsed: true }),
    콧수염: folder({
      mustY:       { value: MOUTH_BOT + MOUTH_CR - 0.004, min: 0.20, max: 0.35, step: 0.002, label: "높이" },
      mustSpreadX: { value: 0.085, min: 0.03, max: 0.18, step: 0.005, label: "좌우 길이" },
      mustMidR:    { value: 0.028, min: 0.01, max: 0.06, step: 0.002, label: "가운데 두께" },
      mustEndR:    { value: 0.009, min: 0.002, max: 0.025, step: 0.001, label: "끝 두께" },
      mustCurlY:   { value: 0.022, min: 0, max: 0.08, step: 0.002, label: "끝 말림" },
    }, { collapsed: true }),
  });

  const { maxPullDist, pull2T, heaviness, headPull, popForce } = useControls("뽑기", {
    maxPullDist: { value: 0.8, min: 0.2, max: 2.0, step: 0.05, label: "뽑히는 거리" },
    pull2T:      { value: 0.6, min: 0.1, max: 0.9, step: 0.05, label: "pull2 기준값" },
    heaviness:   { value: 2.0, min: 0.5, max: 8.0, step: 0.5,  label: "무거워지는 정도" },
    headPull:    { value: 0.05, min: 0, max: 0.3,  step: 0.01, label: "머리 끌려오는 정도" },
    popForce:    { value: 2.0, min: 0.5, max: 5.0, step: 0.1,  label: "튕겨 나가는 힘" },
  }, { collapsed: true });

  // 직접 뽑힌 가닥 (내부 state)
  const [localPulledIds, setLocalPulledIds] = useState<number[]>([]);
  const localPulledRef = useRef(new Set<number>());

  const mat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: "#f4efe6", roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
    }),
    [],
  );

  // ── 3가지 가닥 지오메트리 (층마다 다른 면 수, 휨) ─────────────────────
  const strandGeoInner = useMemo(
    () => buildStrandGeo(rootR * 0.85, tipR, 4, 4, strandCurve * 0.1),
    [rootR, tipR, strandCurve],
  );
  const strandGeoMid = useMemo(
    () => buildStrandGeo(rootR, tipR, 5, 5, strandCurve * 0.5),
    [rootR, tipR, strandCurve],
  );
  const strandGeoOuter = useMemo(
    () => buildStrandGeo(rootR * 1.1, tipR, 6, 6, strandCurve),
    [rootR, tipR, strandCurve],
  );

  // ── 1. 표면 샘플링 ────────────────────────────────────────────────────
  const sampledPoints = useMemo(() => {
    type C = { gPos: THREE.Vector3; nrm: THREE.Vector3; zone: "jaw" | "sideburn" };
    if (!regionData) return [] as C[];
    const { jaw: jawFaces, sideburn: sideburnFaces } = regionData;
    if (jawFaces.size === 0 && sideburnFaces.size === 0) return [] as C[];

    let headMesh: THREE.Mesh | null = null;
    let maxV = 0;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const c = m.geometry?.attributes?.position?.count ?? 0;
      if (c > maxV) { maxV = c; headMesh = m; }
    });
    if (!headMesh) return [] as C[];

    const hm = headMesh as THREE.Mesh;
    scene.updateMatrixWorld(true);
    const meshMat = hm.matrixWorld.clone();
    const normMat = new THREE.Matrix3().getNormalMatrix(meshMat);

    const rng = makeRng(42);
    const origRandom = Math.random;
    Math.random = rng;

    const tPos = new THREE.Vector3(), tNrm = new THREE.Vector3();
    const cands: C[] = [];

    const sampleZone = (faceSet: Set<number>, zone: "jaw" | "sideburn", count: number) => {
      if (faceSet.size === 0) return;
      const subGeo  = extractFaces(hm.geometry, faceSet);
      const sampler = new MeshSurfaceSampler(new THREE.Mesh(subGeo)).build();
      for (let i = 0; i < count; i++) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (sampler as any).sample(tPos, tNrm);
        const gPos = tPos.clone().applyMatrix4(meshMat);
        const nrm  = tNrm.clone().applyMatrix3(normMat).normalize();
        if (nrm.z < -0.1) continue; // 뒤통수 제외
        cands.push({ gPos, nrm, zone });
      }
      subGeo.dispose();
    };

    // Poisson disk 없이 대량 샘플링 → strandData에서 개수 제한
    sampleZone(jawFaces,      "jaw",      12000);
    sampleZone(sideburnFaces, "sideburn",  5000);

    Math.random = origRandom;
    return cands;
  }, [scene, regionData]);

  // ── 2. 가닥 데이터 (wobble 포함) ────────────────────────────────────
  const { strandData, shuffleOrder } = useMemo(() => {
    const down    = new THREE.Vector3(0, -1, 0);
    const worldUp = new THREE.Vector3(0,  1, 0);
    let jawN = 0, sideN = 0;
    const strands: StrandData[] = [];

    const addStrand = (
      root: THREE.Vector3, nrm: THREE.Vector3,
      len: number, zone: "jaw" | "sideburn",
    ) => {
      let tgX = new THREE.Vector3().crossVectors(nrm, worldUp);
      if (tgX.lengthSq() < 0.0001) tgX.set(1, 0, 0);
      else tgX.normalize();
      const tgY = new THREE.Vector3().crossVectors(nrm, tgX).normalize();
      const rngS = makeRng(strands.length * 17 + 42);
      strands.push({
        id: strands.length, zone,
        root: root.clone(), nrm: nrm.clone(),
        len,
        wbX: (rngS() - 0.5) * 2,
        wbY: (rngS() - 0.5) * 2,
        tgX, tgY,
      } as StrandData);
    };

    for (const { gPos, nrm, zone } of sampledPoints) {
      if (symMode) {
        // 대칭 모드: faceX 왼쪽 절반(x ≤ faceX)에서만 샘플링, 오른쪽은 미러
        if (gPos.x > faceX) continue;
        const halfJaw  = Math.ceil(jawCount / 2);
        if (zone === "jaw"      && jawN  >= halfJaw)       continue;
        if (zone === "sideburn" && sideN >= sideburnCount) continue;
      } else {
        if (zone === "jaw"      && jawN  >= jawCount)          continue;
        if (zone === "sideburn" && sideN >= sideburnCount * 2) continue;
      }

      let len: number;
      if (zone === "jaw") {
        // faceX 기준 옆으로 갈수록 짧아짐 (x=0이 아닌 faceX가 중심)
        const lateralT = Math.min(1, Math.abs(gPos.x - faceX) / 0.22);
        len = maxLen - (maxLen - minLen) * lateralT;
        jawN++;
      } else {
        len = sideburnLen;
        sideN++;
      }

      addStrand(gPos, nrm, len, zone);

      if (symMode) {
        // 오른쪽 미러 가닥: faceX 기준으로 x 반전
        const mirRoot = new THREE.Vector3(2 * faceX - gPos.x, gPos.y, gPos.z);
        const mirNrm  = new THREE.Vector3(-nrm.x, nrm.y, nrm.z);
        // 마지막 추가된 가닥의 wbX를 반전해서 대칭 흔들림 적용
        const lastWbX = strands[strands.length - 1].wbX;
        const lastWbY = strands[strands.length - 1].wbY;
        let mirTgX = new THREE.Vector3().crossVectors(mirNrm, worldUp);
        if (mirTgX.lengthSq() < 0.0001) mirTgX.set(-1, 0, 0);
        else mirTgX.normalize();
        const mirTgY = new THREE.Vector3().crossVectors(mirNrm, mirTgX).normalize();
        strands.push({
          id: strands.length, zone,
          root: mirRoot, nrm: mirNrm,
          len,
          wbX: -lastWbX, // x 방향 흔들림 반전 → 거울 대칭
          wbY:  lastWbY,
          tgX: mirTgX, tgY: mirTgY,
        } as StrandData);
      }
    }

    // beardAmount 페이드용 셔플
    const order = seededShuffle(strands.map((_, i) => i), 1234);
    return { strandData: strands, shuffleOrder: order };
  }, [sampledPoints, jawCount, sideburnCount, maxLen, minLen, sideburnLen, faceX, symMode]);

  // ── 3. 3층 매트릭스 ───────────────────────────────────────────────────
  const { innerMats, midMats, outerMats } = useMemo(() => {
    const up   = new THREE.Vector3(0, 1, 0);
    const down = new THREE.Vector3(0, -1, 0);
    const inner: THREE.Matrix4[] = [];
    const mid:   THREE.Matrix4[] = [];
    const outer: THREE.Matrix4[] = [];

    for (const si of shuffleOrder) {
      const s = strandData[si];

      // 고정 흔들림 벡터
      const wobble = s.tgX.clone()
        .multiplyScalar(s.wbX * wobbleAmount)
        .addScaledVector(s.tgY, s.wbY * wobbleAmount);

      const makeMatrix = (surfOff: number, gravF: number, lenR: number): THREE.Matrix4 => {
        const gm  = Math.min(gravityMix * gravF, 1.0);
        const dir = s.nrm.clone()
          .multiplyScalar(1 - gm)
          .addScaledVector(down, gm)
          .add(wobble)
          .normalize();
        const pos = s.root.clone().addScaledVector(s.nrm, surfOff);
        const q   = new THREE.Quaternion().setFromUnitVectors(up, dir);
        return new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, s.len * lenR, 1));
      };

      inner.push(makeMatrix(innerSurfOff, innerGravF, innerLenR));
      mid.push(  makeMatrix(midSurfOff,   midGravF,   midLenR));
      outer.push(makeMatrix(outerSurfOff, outerGravF, outerLenR));
    }
    return { innerMats: inner, midMats: mid, outerMats: outer };
  }, [
    strandData, shuffleOrder,
    gravityMix, wobbleAmount,
    innerLenR, midLenR, outerLenR,
    innerSurfOff, midSurfOff, outerSurfOff,
    innerGravF, midGravF, outerGravF,
  ]);

  // ── 4. InstancedMesh 업데이트 ─────────────────────────────────────────
  const innerRef = useRef<THREE.InstancedMesh>(null);
  const midRef   = useRef<THREE.InstancedMesh>(null);
  const outerRef = useRef<THREE.InstancedMesh>(null);
  const ZERO     = useMemo(() => new THREE.Matrix4().scale(new THREE.Vector3()), []);

  useEffect(() => {
    const visStrands = Math.round(shuffleOrder.length * beardAmount);
    const pulledSet  = new Set([...pulledIds, ...localPulledIds]);

    const updateMesh = (mesh: THREE.InstancedMesh | null, mats: THREE.Matrix4[]) => {
      if (!mesh || mats.length === 0) return;
      if (showRoots) { mesh.count = 0; return; }
      for (let i = 0; i < mats.length; i++) {
        const pulled = pulledSet.has(strandData[shuffleOrder[i]]?.id ?? -1);
        mesh.setMatrixAt(i, pulled ? ZERO : mats[i]);
      }
      mesh.count = Math.min(visStrands, mats.length);
      mesh.instanceMatrix.needsUpdate = true;
    };

    updateMesh(innerRef.current, innerMats);
    updateMesh(midRef.current,   midMats);
    updateMesh(outerRef.current, outerMats);
  }, [innerMats, midMats, outerMats, shuffleOrder, strandData, beardAmount, pulledIds, localPulledIds, ZERO, showRoots]);

  // ── 5. 콧수염 ─────────────────────────────────────────────────────────
  const mustScale = Math.min(1, Math.max(0, beardAmount / 0.2));

  const mustGeoL = useMemo(() => {
    const pts = [
      new THREE.Vector3(0,                    0,         0),
      new THREE.Vector3(-mustSpreadX * 0.4,  -0.003,    -0.003),
      new THREE.Vector3(-mustSpreadX * 0.78, -0.010,    -0.012),
      new THREE.Vector3(-mustSpreadX,         mustCurlY, -0.018),
    ];
    return buildTaperedTube(new THREE.CatmullRomCurve3(pts), 24, 8, mustEndR, mustMidR);
  }, [mustSpreadX, mustMidR, mustEndR, mustCurlY]);

  const mustGeoR = useMemo(() => {
    const pts = [
      new THREE.Vector3(0,                   0,         0),
      new THREE.Vector3(mustSpreadX * 0.4,  -0.003,    -0.003),
      new THREE.Vector3(mustSpreadX * 0.78, -0.010,    -0.012),
      new THREE.Vector3(mustSpreadX,         mustCurlY, -0.018),
    ];
    return buildTaperedTube(new THREE.CatmullRomCurve3(pts), 24, 8, mustEndR, mustMidR);
  }, [mustSpreadX, mustMidR, mustEndR, mustCurlY]);

  // ── 디버그 뿌리 ───────────────────────────────────────────────────────
  const debugGeo = useMemo(() => new THREE.SphereGeometry(0.008, 4, 4), []);
  const debugMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ff2222" }), []);
  const debugRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = debugRef.current;
    if (!mesh) return;
    if (!showRoots || strandData.length === 0) { mesh.count = 0; return; }
    const id = new THREE.Matrix4();
    for (let i = 0; i < strandData.length; i++) {
      id.setPosition(strandData[i].root);
      mesh.setMatrixAt(i, id);
    }
    mesh.count = strandData.length;
    mesh.instanceMatrix.needsUpdate = true;
  }, [strandData, showRoots]);

  // ── 6. 뽑기 인터랙션 ────────────────────────────────────────────────────
  const { camera, gl } = useThree();

  // ── 뽑기 타입 ──
  type GrabState = {
    strandIdx: number; instanceIdx: number;
    rootW: THREE.Vector3; restTipW: THREE.Vector3;
    origLenW: number; plane: THREE.Plane;
    savedI: THREE.Matrix4; savedM: THREE.Matrix4; savedO: THREE.Matrix4;
  };
  type SpringState = {
    instanceIdx: number; rootW: THREE.Vector3; restTipW: THREE.Vector3;
    savedI: THREE.Matrix4; savedM: THREE.Matrix4; savedO: THREE.Matrix4;
    tipOff: THREE.Vector3; vel: THREE.Vector3;
  };
  type PopState = { mesh: THREE.Mesh; vel: THREE.Vector3; angVel: number; age: number };

  const grabRef    = useRef<GrabState | null>(null);
  const springRef  = useRef<SpringState | null>(null);
  const popsRef    = useRef<PopState[]>([]);
  const ptrNDC     = useRef(new THREE.Vector2());
  const deformRef  = useRef<THREE.Mesh>(null);
  const popGrpRef  = useRef<THREE.Group>(null);
  const prevExpr   = useRef<string>("idle");
  const grabMat    = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: "#fffef5", roughness: 0.3, metalness: 0, transparent: true,
    emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.35,
  }), []);
  const popMat     = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: "#f4efe6", roughness: 0.4, transparent: true, opacity: 1,
  }), []);

  // strandData index → instance index
  const instMap = useMemo(() => {
    const m = new Map<number, number>();
    shuffleOrder.forEach((sdIdx, inst) => m.set(sdIdx, inst));
    return m;
  }, [shuffleOrder]);

  const visCount  = Math.round(shuffleOrder.length * beardAmount);
  const visSet    = useMemo(
    () => new Set(shuffleOrder.slice(0, visCount)),
    [shuffleOrder, visCount],
  );

  // ── helpers ──
  const getNDC = (e: { clientX: number; clientY: number }) => {
    const r = gl.domElement.getBoundingClientRect();
    return new THREE.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -((e.clientY - r.top)  / r.height) * 2 + 1,
    );
  };

  const cursorWorld = (ndc: THREE.Vector2, plane: THREE.Plane) => {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(plane, p) ? p : null;
  };

  const hideSingle = (ii: number) => {
    const zm = new THREE.Matrix4().scale(new THREE.Vector3(0,0,0));
    innerRef.current?.setMatrixAt(ii, zm);
    midRef.current?.setMatrixAt(ii, zm);
    outerRef.current?.setMatrixAt(ii, zm);
    if (innerRef.current) innerRef.current.instanceMatrix.needsUpdate = true;
    if (midRef.current)   midRef.current.instanceMatrix.needsUpdate   = true;
    if (outerRef.current) outerRef.current.instanceMatrix.needsUpdate = true;
  };

  const restoreSingle = (ii: number, si: THREE.Matrix4, sm: THREE.Matrix4, so: THREE.Matrix4) => {
    innerRef.current?.setMatrixAt(ii, si);
    midRef.current?.setMatrixAt(ii, sm);
    outerRef.current?.setMatrixAt(ii, so);
    if (innerRef.current) innerRef.current.instanceMatrix.needsUpdate = true;
    if (midRef.current)   midRef.current.instanceMatrix.needsUpdate   = true;
    if (outerRef.current) outerRef.current.instanceMatrix.needsUpdate = true;
  };

  const setExpr = (e: string) => {
    if (e === prevExpr.current) return;
    prevExpr.current = e;
    onExpressionChange?.(e as Expression);
  };

  const buildTube = (root: THREE.Vector3, rest: THREE.Vector3, tip: THREE.Vector3, t: number, rad: number) => {
    const mid = new THREE.Vector3().lerpVectors(rest, tip, Math.pow(t, 0.5));
    return new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([root.clone(), mid, tip.clone()]),
      8, Math.max(0.001, rad), 5, false,
    );
  };

  // ── 포인터 다운: 가장 가까운 가닥 잡기 ──
  const handleDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (!innerRef.current) return;
    const mw  = innerRef.current.matrixWorld;
    const ray = e.ray;

    let bestD = 0.45, bestIdx = -1;
    strandData.forEach((s, si) => {
      if (!visSet.has(si) || localPulledRef.current.has(s.id)) return;
      const d = ray.distanceToPoint(s.root.clone().applyMatrix4(mw));
      if (d < bestD) { bestD = d; bestIdx = si; }
    });
    if (bestIdx < 0) return;

    const s   = strandData[bestIdx];
    const ii  = instMap.get(bestIdx)!;
    const mw2 = innerRef.current.matrixWorld;
    const wSc = new THREE.Vector3(); mw2.decompose(new THREE.Vector3(), new THREE.Quaternion(), wSc);
    const rootW = s.root.clone().applyMatrix4(mw2);

    // original strand tip in world space (using outer layer params for longest visual)
    const down3 = new THREE.Vector3(0,-1,0);
    const wb    = s.tgX.clone().multiplyScalar(s.wbX * wobbleAmount).addScaledVector(s.tgY, s.wbY * wobbleAmount);
    const gm    = Math.min(gravityMix * outerGravF, 1.0);
    const dirLoc = s.nrm.clone().multiplyScalar(1-gm).addScaledVector(down3, gm).add(wb).normalize();
    const nm    = new THREE.Matrix3().getNormalMatrix(mw2);
    const dirW  = dirLoc.clone().applyMatrix3(nm).normalize();
    const origLenW = s.len * outerLenR * wSc.y;
    const restTipW = rootW.clone().addScaledVector(dirW, origLenW);

    // drag plane facing camera
    const camDir = new THREE.Vector3().subVectors(rootW, camera.position).normalize();
    const plane  = new THREE.Plane(camDir, -camDir.dot(rootW));

    // save matrices
    const si2 = new THREE.Matrix4(), sm = new THREE.Matrix4(), so = new THREE.Matrix4();
    innerRef.current.getMatrixAt(ii, si2);
    midRef.current?.getMatrixAt(ii, sm);
    outerRef.current?.getMatrixAt(ii, so);

    hideSingle(ii);
    if (deformRef.current) {
      deformRef.current.geometry = buildTube(rootW, restTipW, restTipW, 0, rootR * wSc.x);
      deformRef.current.visible  = true;
    }

    grabRef.current = { strandIdx: bestIdx, instanceIdx: ii, rootW, restTipW, origLenW, plane, savedI: si2, savedM: sm, savedO: so };
    ptrNDC.current.copy(getNDC(e));
    onGrabbing?.(true);
  };

  // ── canvas 이벤트: move + up은 mesh 밖에서도 동작 ──
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!grabRef.current) return;
      ptrNDC.current.copy(getNDC(e));
    };
    const onUp = () => {
      const g = grabRef.current;
      if (!g) return;
      grabRef.current = null;
      const mw2 = innerRef.current?.matrixWorld;
      const wSc = new THREE.Vector3();
      if (mw2) mw2.decompose(new THREE.Vector3(), new THREE.Quaternion(), wSc);
      const curTip = cursorWorld(ptrNDC.current, g.plane) ?? g.restTipW.clone();
      springRef.current = {
        instanceIdx: g.instanceIdx, rootW: g.rootW, restTipW: g.restTipW,
        savedI: g.savedI, savedM: g.savedM, savedO: g.savedO,
        tipOff: curTip.clone().sub(g.restTipW),
        vel: new THREE.Vector3(),
      };
      setExpr("idle");
      if (headOffsetRef) { headOffsetRef.current.x = 0; headOffsetRef.current.y = 0; }
      onGrabbing?.(false);
    };
    gl.domElement.addEventListener("pointermove",   onMove);
    gl.domElement.addEventListener("pointerup",     onUp);
    gl.domElement.addEventListener("pointercancel", onUp);
    return () => {
      gl.domElement.removeEventListener("pointermove",   onMove);
      gl.domElement.removeEventListener("pointerup",     onUp);
      gl.domElement.removeEventListener("pointercancel", onUp);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl]);

  // ── useFrame: 당기기 / 튕기기 / 팝 애니메이션 ──
  useFrame((_, dt) => {
    const mw = innerRef.current?.matrixWorld;
    if (!mw) return;
    const wSc = new THREE.Vector3();
    mw.decompose(new THREE.Vector3(), new THREE.Quaternion(), wSc);
    const radW = rootR * wSc.x;

    // === 당기기 ===
    if (grabRef.current) {
      const g = grabRef.current;
      const cw = cursorWorld(ptrNDC.current, g.plane);
      if (!cw) return;
      const pullVec = cw.clone().sub(g.rootW);
      const pullD   = pullVec.length();
      const tension = Math.min(1, pullD / maxPullDist);
      const follow  = 1 / (1 + tension * heaviness);
      const tipW    = g.rootW.clone().addScaledVector(pullVec, follow);

      // 표정
      if (tension <= 0.01)      setExpr("idle");
      else if (tension < pull2T) setExpr("pull1");
      else                       setExpr("pull2");

      // 머리 끌림
      if (headOffsetRef) {
        const pd = pullVec.clone().normalize();
        headOffsetRef.current.x = pd.x * tension * headPull;
        headOffsetRef.current.y = pd.y * tension * headPull;
      }

      // 가닥 변형
      if (deformRef.current) {
        deformRef.current.geometry.dispose();
        deformRef.current.geometry = buildTube(g.rootW, g.restTipW, tipW, tension, radW);
      }

      // 뽑힘
      if (tension >= 1) {
        const popDir = pullVec.clone().normalize();
        const pmesh  = new THREE.Mesh(
          buildTube(g.rootW, g.restTipW, tipW, 1, radW),
          popMat.clone() as THREE.MeshPhysicalMaterial,
        );
        popGrpRef.current?.add(pmesh);
        popsRef.current.push({
          mesh: pmesh,
          vel: popDir.clone().multiplyScalar(popForce)
                .add(new THREE.Vector3((Math.random()-0.5)*0.4, 0.3+(Math.random()*0.2), (Math.random()-0.5)*0.4)),
          angVel: (Math.random()-0.5) * 12,
          age: 0,
        });

        if (deformRef.current) { deformRef.current.visible = false; deformRef.current.geometry = new THREE.BufferGeometry(); }

        const pulledId = strandData[g.strandIdx].id;
        localPulledRef.current.add(pulledId);
        setLocalPulledIds(p => [...p, pulledId]);
        grabRef.current = null;
        setExpr("idle");
        if (headOffsetRef) { headOffsetRef.current.x = 0; headOffsetRef.current.y = 0; }
        onGrabbing?.(false);
        onPulled?.(pulledId);
        console.log("뽑힘: 가닥", pulledId);
      }
      return;
    }

    // === 탄성 복귀 ===
    if (springRef.current) {
      const sp = springRef.current;
      const force = sp.tipOff.clone().negate().multiplyScalar(240).addScaledVector(sp.vel, -18);
      sp.vel.addScaledVector(force, dt);
      sp.tipOff.add(sp.vel.clone().multiplyScalar(dt));
      const tipW = sp.restTipW.clone().add(sp.tipOff);
      const t    = Math.min(1, sp.tipOff.length() / (maxPullDist * 0.5));
      if (deformRef.current) {
        deformRef.current.geometry.dispose();
        deformRef.current.geometry = buildTube(sp.rootW, sp.restTipW, tipW, t, radW);
        deformRef.current.visible  = sp.tipOff.length() > 0.004;
      }
      if (sp.tipOff.length() < 0.004 && sp.vel.length() < 0.01) {
        restoreSingle(sp.instanceIdx, sp.savedI, sp.savedM, sp.savedO);
        if (deformRef.current) deformRef.current.visible = false;
        springRef.current = null;
      }
      return;
    }

    // === 팝 애니메이션 ===
    popsRef.current = popsRef.current.filter(pop => {
      pop.age += dt;
      const t = pop.age / 0.55;
      if (t >= 1) {
        popGrpRef.current?.remove(pop.mesh);
        pop.mesh.geometry.dispose();
        (pop.mesh.material as THREE.Material).dispose();
        return false;
      }
      pop.vel.y -= 4 * dt;
      pop.mesh.position.addScaledVector(pop.vel, dt);
      pop.mesh.rotation.z += pop.angVel * dt;
      pop.angVel *= 1 - dt * 3;
      (pop.mesh.material as THREE.MeshPhysicalMaterial).opacity = 1 - t * t;
      return true;
    });
  });

  if (paintMode) return null;
  if (beardAmount <= 0 && mustScale <= 0) return null;

  return (
    <group>
      <instancedMesh ref={innerRef} args={[strandGeoInner, mat, MAX_INST]} />
      <instancedMesh ref={midRef}   args={[strandGeoMid,   mat, MAX_INST]} />
      <instancedMesh ref={outerRef} args={[strandGeoOuter, mat, MAX_INST]} />
      <instancedMesh ref={debugRef} args={[debugGeo, debugMat, Math.max(1, MAX_INST)]} />

      {/* 뽑기 히트 플레인 (수염 앞에 위치) */}
      <mesh position={[faceX, -0.05, 0.6]} onPointerDown={handleDown}>
        <planeGeometry args={[0.9, 1.2]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>

      {/* 당기는 가닥 (변형 메시) */}
      <mesh ref={deformRef} material={grabMat} visible={false}>
        <bufferGeometry />
      </mesh>

      {/* 팝 애니메이션 그룹 */}
      <group ref={popGrpRef} />

      {showStats && <PerfDisplay strandCount={strandData.length} />}

      {mustScale > 0 && (
        <group position={[faceX, mustY, MUST_Z]} scale={mustScale}>
          <mesh geometry={mustGeoL} material={mat} />
          <mesh geometry={mustGeoR} material={mat} />
        </group>
      )}
    </group>
  );
}
