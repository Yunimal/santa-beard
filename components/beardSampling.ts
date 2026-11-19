import * as THREE from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";
import { extractFaces } from "./beardGeometry";
import type { RegionData } from "./BeardPainter";

// ── 타입 ──────────────────────────────────────────────────────────────────────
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

// ── PRNG ──────────────────────────────────────────────────────────────────────
export function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = t + Math.imul(t ^ (t >>> 7), 61 | t) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(arr: T[], seed: number): T[] {
  const rng = makeRng(seed);
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── 표면 샘플링 ───────────────────────────────────────────────────────────────
type SampleCandidate = { gPos: THREE.Vector3; nrm: THREE.Vector3; zone: "jaw" | "sideburn" };

export function sampleBeardSurface(
  scene: THREE.Object3D,
  regionData: { jaw: Set<number>; sideburn: Set<number> } | null,
): SampleCandidate[] {
  if (!regionData) return [];
  const { jaw: jawFaces, sideburn: sideburnFaces } = regionData;
  if (jawFaces.size === 0 && sideburnFaces.size === 0) return [];

  let headMesh: THREE.Mesh | null = null;
  let maxV = 0;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const c = m.geometry?.attributes?.position?.count ?? 0;
    if (c > maxV) { maxV = c; headMesh = m; }
  });
  if (!headMesh) return [];

  const hm = headMesh as THREE.Mesh;
  scene.updateMatrixWorld(true);
  const meshMat = hm.matrixWorld.clone();
  const normMat = new THREE.Matrix3().getNormalMatrix(meshMat);

  const rng = makeRng(42);
  const origRandom = Math.random;
  Math.random = rng;

  const tPos = new THREE.Vector3(), tNrm = new THREE.Vector3();
  const cands: SampleCandidate[] = [];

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
}

// ── 가닥 데이터 생성 ──────────────────────────────────────────────────────────
export function buildStrandData(
  sampledPoints: SampleCandidate[],
  params: {
    jawCount: number; sideburnCount: number;
    maxLen: number; minLen: number; sideburnLen: number;
    faceX: number; symMode: boolean;
  },
): { strandData: StrandData[]; shuffleOrder: number[] } {
  const { jawCount, sideburnCount, maxLen, minLen, sideburnLen, faceX, symMode } = params;
  const worldUp = new THREE.Vector3(0, 1, 0);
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
      const halfJaw = Math.ceil(jawCount / 2);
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

  const shuffleOrder = seededShuffle(strands.map((_, i) => i), 1234);
  return { strandData: strands, shuffleOrder };
}

// RegionData re-export so callers don't need to reach into BeardPainter
export type { RegionData };
