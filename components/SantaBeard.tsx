"use client";
import { useMemo, useRef, useEffect, useState } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useControls, folder } from "leva";
import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { type RegionData } from "./BeardPainter";
import { useBeardPuller } from "./BeardPuller";
import { grabDebugStore } from "@/stores/grabDebugStore";
import { overlayStore } from "@/stores/overlayStore";

const MOUTH_Y   = 0.24;
const MOUTH_CR  = 0.0147;
const MOUTH_BOT = MOUTH_Y - 0.030 - MOUTH_CR;
const MUST_Z    = 0.313;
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
  wbX:  number;
  wbY:  number;
  tgX:  THREE.Vector3;
  tgY:  THREE.Vector3;
};

// ── 메인 컴포넌트 ─────────────────────────────────────────────────────────
export function SantaBeard({
  faceX,
  pulledIds = [],
  paintMode = false,
}: {
  faceX: number;
  pulledIds?: number[];
  paintMode?: boolean;
}) {
  const { scene } = useGLTF("/models/santa-head.glb");
  const { camera, gl } = useThree();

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

  const mat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: "#f4efe6", roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
    }),
    [],
  );

  // ── 3가지 가닥 지오메트리 ────────────────────────────────────────────────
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
        if (nrm.z < -0.1) continue;
        cands.push({ gPos, nrm, zone });
      }
      subGeo.dispose();
    };

    sampleZone(jawFaces,      "jaw",      12000);
    sampleZone(sideburnFaces, "sideburn",  5000);

    Math.random = origRandom;
    return cands;
  }, [scene, regionData]);

  // ── 2. 가닥 데이터 ───────────────────────────────────────────────────
  const { strandData, shuffleOrder } = useMemo(() => {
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
        const lateralT = Math.min(1, Math.abs(gPos.x - faceX) / 0.22);
        len = maxLen - (maxLen - minLen) * lateralT;
        jawN++;
      } else {
        len = sideburnLen;
        sideN++;
      }

      addStrand(gPos, nrm, len, zone);

      if (symMode) {
        const mirRoot = new THREE.Vector3(2 * faceX - gPos.x, gPos.y, gPos.z);
        const mirNrm  = new THREE.Vector3(-nrm.x, nrm.y, nrm.z);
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
          wbX: -lastWbX,
          wbY:  lastWbY,
          tgX: mirTgX, tgY: mirTgY,
        } as StrandData);
      }
    }

    const order = seededShuffle(strands.map((_, i) => i), 1234);
    return { strandData: strands, shuffleOrder: order };
  }, [sampledPoints, jawCount, sideburnCount, maxLen, minLen, sideburnLen, faceX, symMode]);

  const [internalPulledIds, setInternalPulledIds] = useState<number[]>([]);
  const { startGrab, isIdle } = useBeardPuller({
    strandData,
    shuffleOrder,
    onPulled: (id) => setInternalPulledIds((prev) => [...prev, id]),
  });

  // ── 3. 3층 매트릭스 ───────────────────────────────────────────────────
  const { innerMats, midMats, outerMats } = useMemo(() => {
    const up   = new THREE.Vector3(0, 1, 0);
    const down = new THREE.Vector3(0, -1, 0);
    const inner: THREE.Matrix4[] = [];
    const mid:   THREE.Matrix4[] = [];
    const outer: THREE.Matrix4[] = [];

    for (const si of shuffleOrder) {
      const s = strandData[si];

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
    const pulledSet  = new Set([...pulledIds, ...internalPulledIds]);

    const updateMesh = (mesh: THREE.InstancedMesh | null, mats: THREE.Matrix4[]) => {
      if (!mesh || mats.length === 0) return;
      if (showRoots) { mesh.count = 0; return; }
      for (let i = 0; i < mats.length; i++) {
        const pulled = pulledSet.has(strandData[shuffleOrder[i]]?.id ?? -1);
        mesh.setMatrixAt(i, pulled ? ZERO : mats[i]);
      }
      mesh.count = Math.min(visStrands, mats.length);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.computeBoundingBox();
    };

    updateMesh(innerRef.current, innerMats);
    updateMesh(midRef.current,   midMats);
    updateMesh(outerRef.current, outerMats);
  }, [innerMats, midMats, outerMats, shuffleOrder, strandData, beardAmount, pulledIds, internalPulledIds, ZERO, showRoots]);

  // ── 5. 화면 좌표 기반 pointerdown 판정 ───────────────────────────────
  // Refs for stable closure in the DOM handler
  const beardAmountRef     = useRef(beardAmount);
  const internalPulledRef  = useRef(internalPulledIds);
  const externalPulledRef  = useRef(pulledIds);
  const strandDataRef      = useRef(strandData);
  const shuffleOrderRef    = useRef(shuffleOrder);
  const startGrabRef       = useRef(startGrab);
  const isIdleRef          = useRef(isIdle);
  useEffect(() => { beardAmountRef.current    = beardAmount;      }, [beardAmount]);
  useEffect(() => { internalPulledRef.current = internalPulledIds;}, [internalPulledIds]);
  useEffect(() => { externalPulledRef.current = pulledIds;        }, [pulledIds]);
  useEffect(() => { strandDataRef.current     = strandData;       }, [strandData]);
  useEffect(() => { shuffleOrderRef.current   = shuffleOrder;     }, [shuffleOrder]);
  useEffect(() => { startGrabRef.current      = startGrab;        }, [startGrab]);
  useEffect(() => { isIdleRef.current         = isIdle;           }, [isIdle]);

  // overlayStore: strandCount·showStats 동기화
  useEffect(() => { overlayStore.update({ strandCount: strandData.length }); }, [strandData]);
  useEffect(() => { overlayStore.update({ showStats }); }, [showStats]);

  useEffect(() => {
    const canvas = gl.domElement;
    console.log("잡기 리스너 등록됨");

    const handleDown = (e: PointerEvent) => {
      if (!isIdleRef.current()) return;

      const mesh = outerRef.current;
      if (!mesh) return;

      const rect   = canvas.getBoundingClientRect();
      const px     = e.clientX - rect.left;
      const py     = e.clientY - rect.top;
      const radius = grabDebugStore.get().grabRadius;

      const strands  = strandDataRef.current;
      const order    = shuffleOrderRef.current;
      const beardAmt = beardAmountRef.current;
      const pulledSet = new Set([
        ...externalPulledRef.current,
        ...internalPulledRef.current,
      ]);

      const visCount    = Math.round(order.length * beardAmt);
      const nSamples    = Math.max(2, grabDebugStore.get().grabSamples);
      const instanceMat = new THREE.Matrix4();
      const worldPt     = new THREE.Vector3();
      const tmpNdc      = new THREE.Vector3();
      const camDir      = new THREE.Vector3();
      camera.getWorldDirection(camDir);

      let bestJ    = -1;
      let bestDist = Infinity;

      for (let j = 0; j < visCount; j++) {
        const strand = strands[order[j]];
        if (!strand || pulledSet.has(strand.id)) continue;

        mesh.getMatrixAt(j, instanceMat);

        // 뿌리(root)가 카메라 뒤면 가닥 전체 제외
        worldPt.set(0, 0, 0).applyMatrix4(instanceMat).applyMatrix4(mesh.matrixWorld);
        if (worldPt.clone().sub(camera.position).dot(camDir) < 0) continue;

        // 가닥을 nSamples 지점으로 샘플링, 가장 가까운 거리를 이 가닥의 대표 거리로 사용
        let strandDist = Infinity;
        for (let s = 0; s < nSamples; s++) {
          const t = s / (nSamples - 1); // 0(뿌리) → 1(끝)
          worldPt.set(0, t, 0).applyMatrix4(instanceMat).applyMatrix4(mesh.matrixWorld);

          tmpNdc.copy(worldPt).project(camera);
          if (tmpNdc.z > 1) continue;

          const sx   = (tmpNdc.x * 0.5 + 0.5) * rect.width;
          const sy   = (1 - (tmpNdc.y * 0.5 + 0.5)) * rect.height;
          const dist = Math.hypot(sx - px, sy - py);
          if (dist < strandDist) strandDist = dist;
        }

        if (strandDist < bestDist) {
          bestDist = strandDist;
          bestJ    = j;
        }
      }

      console.log(
        `pointerdown 감지, 후보 ${visCount}개, 가장 가까운 거리 ${bestDist === Infinity ? "∞" : bestDist.toFixed(1)}px`,
      );

      if (bestJ >= 0 && bestDist <= radius) {
        const strand = strands[order[bestJ]];
        console.log(`잡음: #${strand.id} (거리 ${bestDist.toFixed(1)}px)`);

        // 가닥 뿌리를 grab point로
        mesh.getMatrixAt(bestJ, instanceMat);
        const grabPoint = new THREE.Vector3().applyMatrix4(instanceMat).applyMatrix4(mesh.matrixWorld);

        e.stopImmediatePropagation();
        startGrabRef.current(strand.id, grabPoint, e.pointerId);
      }
    };

    // capture 단계로 등록: 가닥 잡았을 때 OrbitControls가 drag를 시작하지 않도록
    canvas.addEventListener("pointerdown", handleDown, { capture: true });
    return () => canvas.removeEventListener("pointerdown", handleDown, { capture: true });
  }, [gl, camera]); // gl·camera는 안정적 참조

  // ── 6. 콧수염 ─────────────────────────────────────────────────────────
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

  const pulledSet = useMemo(
    () => new Set([...pulledIds, ...internalPulledIds]),
    [pulledIds, internalPulledIds],
  );

  // ── FPS 추적 + 잡기 디버그 점 계산 (Canvas 안에서만 camera·matrixWorld 접근 가능) ──
  const fpsRef = useRef({ frames: 0, last: 0 });
  useFrame(({ clock }) => {
    // FPS
    fpsRef.current.frames++;
    const now = clock.elapsedTime;
    if (now - fpsRef.current.last >= 1.0) {
      overlayStore.update({
        fps: Math.round(fpsRef.current.frames / (now - fpsRef.current.last)),
      });
      fpsRef.current.frames = 0;
      fpsRef.current.last   = now;
    }

    // 잡기 디버그 점: show=false면 빈 배열로 초기화하고 종료
    if (!grabDebugStore.get().show) {
      if (grabDebugStore.get().dots.length > 0) grabDebugStore.update({ dots: [] });
      return;
    }

    const mesh = outerRef.current;
    if (!mesh) { grabDebugStore.update({ dots: [] }); return; }

    const rect     = gl.domElement.getBoundingClientRect();
    const order    = shuffleOrderRef.current;
    const strands  = strandDataRef.current;
    const beardAmt = beardAmountRef.current;
    const visCount = Math.round(order.length * beardAmt);

    const nSamples    = Math.max(2, grabDebugStore.get().grabSamples);
    const pSet        = new Set([...externalPulledRef.current, ...internalPulledRef.current]);
    const instanceMat = new THREE.Matrix4();
    const worldPt     = new THREE.Vector3();
    const tmpNdc      = new THREE.Vector3();
    const newDots: { x: number; y: number }[] = [];

    for (let j = 0; j < visCount; j++) {
      const sid = strands[order[j]]?.id;
      if (sid == null || pSet.has(sid)) continue;

      mesh.getMatrixAt(j, instanceMat);

      for (let s = 0; s < nSamples; s++) {
        const t = s / (nSamples - 1); // 0(뿌리) → 1(끝)
        worldPt.set(0, t, 0).applyMatrix4(instanceMat).applyMatrix4(mesh.matrixWorld);
        tmpNdc.copy(worldPt).project(camera);
        if (tmpNdc.z > 1) continue;

        newDots.push({
          x: rect.left + (tmpNdc.x * 0.5 + 0.5) * rect.width,
          y: rect.top  + (1 - (tmpNdc.y * 0.5 + 0.5)) * rect.height,
        });
      }
    }
    grabDebugStore.update({ dots: newDots });
  });

  if (paintMode) return null;
  if (beardAmount <= 0 && mustScale <= 0) return null;

  return (
    <group>
      <instancedMesh ref={innerRef} args={[strandGeoInner, mat, MAX_INST]} raycast={() => null} />
      <instancedMesh ref={midRef}   args={[strandGeoMid,   mat, MAX_INST]} raycast={() => null} />
      <instancedMesh ref={outerRef} args={[strandGeoOuter, mat, MAX_INST]} raycast={() => null} />
      <instancedMesh ref={debugRef} args={[debugGeo, debugMat, Math.max(1, MAX_INST)]} />

      {mustScale > 0 && (
        <group position={[faceX, mustY, MUST_Z]} scale={mustScale}>
          <mesh geometry={mustGeoL} material={mat} />
          <mesh geometry={mustGeoR} material={mat} />
        </group>
      )}
    </group>
  );
}
