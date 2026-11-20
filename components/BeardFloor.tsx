"use client";
import { useMemo, useRef, useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { buildFallingStrandGeo } from "./beardGeometry";
import { generateFloorData, type FloorStrandDatum } from "./floorData";
import { useGameStore, type GamePhase } from "@/stores/gameStore";
import { overlayStore } from "@/stores/overlayStore";
import { pickRandomWish } from "./mockWishes";

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

function makeCandyCaneTexture(): THREE.CanvasTexture {
  const W = 2, H = 32;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const bands = 8;
  const bH = H / bands;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#cc1111" : "#11aa11";
    ctx.fillRect(0, i * bH, W, bH);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace  = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2.5);
  return tex;
}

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
  grad.addColorStop(0,    "rgba(255, 240, 180, 1.0)");
  grad.addColorStop(0.25, "rgba(255, 220, 120, 0.7)");
  grad.addColorStop(0.55, "rgba(255, 190,  80, 0.3)");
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

function FloorGlow({ pos, glowScale, pulseAmp, pulseSpeed }: {
  pos: THREE.Vector3;
  glowScale: number;
  pulseAmp: number;
  pulseSpeed: number;
}) {
  const ref     = useRef<THREE.Sprite>(null);
  const texture = useMemo(() => makeGlowTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.scale.setScalar(glowScale + pulseAmp * Math.sin(t * pulseSpeed));
  });

  return (
    <sprite ref={ref} position={pos.toArray()}>
      <spriteMaterial
        map={texture}
        transparent
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        opacity={0.95}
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

function FloorClickDetector({ worldPos, clickRadius }: {
  worldPos: THREE.Vector3;
  clickRadius: number;
}) {
  const { camera, gl, size } = useThree();
  const projRef        = useRef(new THREE.Vector2());
  const clickRadiusRef = useRef(clickRadius);
  useEffect(() => { clickRadiusRef.current = clickRadius; }, [clickRadius]);

  useEffect(() => {
    console.log("[FloorClickDetector] 마운트됨 — phase=floor 확인됨");
    return () => console.log("[FloorClickDetector] 언마운트됨");
  }, []);

  useFrame(() => {
    const v = worldPos.clone().project(camera);
    projRef.current.set(
      ((v.x + 1) / 2) * size.width,
      ((1 - v.y) / 2) * size.height,
    );
  });

  useEffect(() => {
    const canvas = gl.domElement;
    // pointerdown 시작 위치 추적 (터치 살짝 움직임 허용)
    const tapRef = { x: 0, y: 0, active: false, pointerId: -1 };

    const onPointerDown = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const isTouch = e.pointerType === "touch";
      const r = clickRadiusRef.current * (isTouch ? 1.5 : 1);
      const dx = cx - projRef.current.x;
      const dy = cy - projRef.current.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      overlayStore.update({
        floorTapInfo: `바닥 탭: 거리 ${dist.toFixed(1)}px / 반경 ${r.toFixed(1)}px / ${e.pointerType}`,
      });

      if (dist <= r) {
        tapRef.x = e.clientX;
        tapRef.y = e.clientY;
        tapRef.active = true;
        tapRef.pointerId = e.pointerId;
        // OrbitControls가 drag를 시작하지 않도록 (beardPicking.ts와 동일한 패턴)
        e.preventDefault();
        e.stopImmediatePropagation();
      } else {
        tapRef.active = false;
      }
    };

    // 10px 이내 움직임은 탭으로 인정
    const onPointerUp = (e: PointerEvent) => {
      if (!tapRef.active || e.pointerId !== tapRef.pointerId) return;
      tapRef.active = false;
      if (Math.hypot(e.clientX - tapRef.x, e.clientY - tapRef.y) <= 10) {
        useGameStore.getState().openSelectedWish(pickRandomWish());
      }
    };

    // capture:true — OrbitControls(bubble phase)보다 먼저 실행되어 터치 drag 차단
    canvas.addEventListener("pointerdown", onPointerDown, { capture: true });
    canvas.addEventListener("pointerup", onPointerUp);
    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown, { capture: true });
      canvas.removeEventListener("pointerup", onPointerUp);
    };
  }, [gl]);

  return null;
}

// ── 메인 BeardFloor ───────────────────────────────────────────────────────────

export function BeardFloor() {
  const phase               = useGameStore(s => s.phase);
  const strandDismissed     = useGameStore(s => s.strandDismissed);
  const mountKey            = useGameStore(s => s.mountKey);
  const setSelectedFloorPos = useGameStore(s => s.setSelectedFloorPos);

  const { floorLenMul, floorThickMul, floorSpread, floorPeakH } = useControls("바닥 수염", {
    floorLenMul:   { value: 1.5,  min: 0.5, max: 4.0,  step: 0.05,  label: "길이 배율" },
    floorThickMul: { value: 0.3,  min: 0.1, max: 2.0,  step: 0.05,  label: "굵기 배율" },
    floorSpread:   { value: 1.35, min: 0.3, max: 3.0,  step: 0.05,  label: "퍼지는 반경" },
    floorPeakH:    { value: 0.06, min: 0,   max: 0.3,  step: 0.005, label: "더미 높이" },
  });

  const {
    glowScale, glowPulseAmp, glowPulseSpeed,
    emissiveBase, emissivePulseAmp,
    floatAmp, floatSpeed, floatBaseY,
    spotIntensity, clickRadius,
    dimColorFloor,
  } = useControls("선택 수염", {
    glowScale:        { value: 1.5,    min: 0.3, max: 5.0,  step: 0.05, label: "글로우 크기" },
    glowPulseAmp:     { value: 0.35,   min: 0,   max: 1.5,  step: 0.05, label: "글로우 맥박폭" },
    glowPulseSpeed:   { value: 0.6,    min: 0.1, max: 3.0,  step: 0.1,  label: "글로우 맥박 속도" },
    emissiveBase:     { value: 2.5,    min: 0.5, max: 6.0,  step: 0.1,  label: "emissive 기본강도" },
    emissivePulseAmp: { value: 0.6,    min: 0,   max: 2.0,  step: 0.1,  label: "emissive 맥박폭" },
    floatAmp:         { value: 0.07,   min: 0,   max: 0.3,  step: 0.005,label: "둥둥 높이폭" },
    floatSpeed:       { value: 0.5,    min: 0.1, max: 2.0,  step: 0.05, label: "둥둥 속도" },
    floatBaseY:       { value: 0.15,   min: 0,   max: 0.5,  step: 0.01, label: "띄워진 높이" },
    spotIntensity:    { value: 2.0,    min: 0,   max: 10.0, step: 0.1,  label: "스포트라이트 강도" },
    clickRadius:      { value: 120,    min: 20,  max: 300,  step: 5,    label: "클릭 반경 (px)" },
    dimColorFloor:    { value: "#bfb8ae",                               label: "floor 일반 수염색" },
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

  const selectedMat = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: "#fffef4",
      roughness: 0.25, metalness: 0,
      clearcoat: 0.7, clearcoatRoughness: 0.15,
      emissive: new THREE.Color("#ffd080"),
      emissiveIntensity: 2.5,
    });
    mat.toneMapped = false;
    return mat;
  }, []);

  useEffect(() => () => { normalMat.dispose(); dimMat.dispose(); selectedMat.dispose(); }, [normalMat, dimMat, selectedMat]);

  // 캔디케인 소재 (strand_lit/replied 에서 활성화)
  const candyData = useMemo(() => {
    const tex = makeCandyCaneTexture();
    const mat = new THREE.MeshPhysicalMaterial({
      roughness: 0.2, metalness: 0,
      clearcoat: 0.9, clearcoatRoughness: 0.1,
      map: tex,
      emissive: new THREE.Color("#ffffff"),
      emissiveMap: tex,
      emissiveIntensity: 5.0,
      toneMapped: false,
    });
    return { mat, tex };
  }, []);
  useEffect(() => () => { candyData.mat.dispose(); candyData.tex.dispose(); }, [candyData]);

  type CandyMode = "off" | "flash" | "steady";
  const candyRef = useRef<{ mode: CandyMode; flashProg: number }>({ mode: "off", flashProg: 0 });

  // floor 단계에서 나머지 수염 어둡게 → 선택 수염 대비 강화
  useEffect(() => {
    if (phase === "floor") {
      normalMat.color.set(dimColorFloor);
      dimMat.color.set(dimColorFloor);
    } else {
      normalMat.color.set("#f4efe6");
      dimMat.color.set("#f4efe6");
    }
  }, [phase, normalMat, dimMat, dimColorFloor]);

  const floorData = useMemo(
    () => generateFloorData(2000, floorSpread, floorPeakH, floorSpread * floorSpread * 0.89),
    [floorSpread, floorPeakH],
  );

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
  // mountKey가 바뀔 때마다 새 회차의 선택 수염을 재추첨
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floorData, mountKey]);

  useEffect(() => {
    if (phase === "floor") {
      setSelectedFloorPos([selectedWorldPos.x, selectedWorldPos.y, selectedWorldPos.z]);
    }
  }, [phase, selectedWorldPos, setSelectedFloorPos]);

  // 글로우 · 파티클 위치: 수염의 평균 떠 있는 높이에 고정
  const glowPos = useMemo(
    () => new THREE.Vector3(selectedWorldPos.x, selectedWorldPos.y + floatBaseY, selectedWorldPos.z),
    [selectedWorldPos, floatBaseY],
  );

  const normalMeshRefs  = useRef<Array<THREE.InstancedMesh | null>>(Array(NUM_BUCKETS).fill(null));
  const dimMeshRefs     = useRef<Array<THREE.InstancedMesh | null>>(Array(NUM_BUCKETS).fill(null));
  const selectedMeshRef = useRef<THREE.InstancedMesh | null>(null);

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

  // 선택 수염 floating 애니메이션용 캐시 (매 프레임 object 생성 방지)
  const selAnimRef = useRef({ s: 1, quat: new THREE.Quaternion(), baseY: FLOOR_WORLD_Y, x: 0, z: 0 });
  const m4Ref      = useRef(new THREE.Matrix4());
  const posVecRef  = useRef(new THREE.Vector3());
  const sclVecRef  = useRef(new THREE.Vector3());

  // 상승/훌쩍 애니메이션 state
  type RiseMode = "idle" | "rising" | "risen" | "sniffling" | "gone";
  const riseRef  = useRef<{ mode: RiseMode; progress: number }>({ mode: "idle", progress: 0 });
  const phaseRef = useRef<GamePhase>(phase);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  useEffect(() => {
    if (phase === "reading") {
      riseRef.current = { mode: "rising", progress: 0 };
    } else if (
      phase !== "replying" && phase !== "sending_reply" &&
      phase !== "strand_lit" && phase !== "replied"
    ) {
      const m = riseRef.current.mode;
      if (m !== "sniffling" && m !== "gone") riseRef.current.mode = "idle";
    }
  }, [phase]);

  // strand_lit: 캔디케인 소재로 교체 + 반짝임 시작
  useEffect(() => {
    if (phase !== "strand_lit") return;
    candyRef.current = { mode: "flash", flashProg: 0 };
    const mesh = selectedMeshRef.current;
    if (mesh) (mesh as THREE.InstancedMesh).material = candyData.mat;
  }, [phase, candyData]);

  useEffect(() => {
    if (!strandDismissed) return;
    riseRef.current = { mode: "sniffling", progress: 0 };
  }, [strandDismissed]);

  // 소원 또 빌기: candy cane, rise 애니메이션, 메시 소재 초기화
  useEffect(() => {
    if (mountKey === 0) return;
    candyRef.current = { mode: "off", flashProg: 0 };
    riseRef.current  = { mode: "idle", progress: 0 };
    const mesh = selectedMeshRef.current;
    if (mesh) (mesh as THREE.InstancedMesh).material = selectedMat;
  }, [mountKey, selectedMat]);

  useEffect(() => {
    const d = selectedDatum;
    const s = STRAND_SCALE * (0.8 + d.thickness * 0.4);
    const quat = new THREE.Quaternion();
    quat.setFromEuler(new THREE.Euler(-Math.PI / 2 + d.tiltX, d.rotY, d.tiltZ, "YXZ"));
    selAnimRef.current = { s, quat, baseY: FLOOR_WORLD_Y + d.yOff, x: d.x, z: d.z };
  }, [selectedDatum]);

  // 2단계 수염: emissive 맥박 + 위아래 둥둥 + 상승/훌쩍 + 캔디케인
  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const candy = candyRef.current;

    if (candy.mode !== "off") {
      // 캔디케인 활성화: 반짝임 → 조용한 맥박
      if (candy.mode === "flash") {
        candy.flashProg = Math.min(1, candy.flashProg + delta / 0.4);
        candyData.mat.emissiveIntensity = 5.0 + Math.max(0, 1 - candy.flashProg) * 7;
        if (candy.flashProg >= 1) candy.mode = "steady";
      } else {
        candyData.mat.emissiveIntensity = 4.5 + 0.5 * Math.sin(t * 2.5);
      }
    } else {
      // 일반 selectedMat emissive 맥박
      selectedMat.emissive.set("#ffd080");
      selectedMat.emissiveIntensity = emissiveBase + emissivePulseAmp * Math.sin(t * 1.4);
    }

    const mesh = selectedMeshRef.current;
    if (!mesh) return;

    const rise = riseRef.current;

    if (rise.mode === "gone") {
      mesh.count = 0;
      mesh.instanceMatrix.needsUpdate = true;
      return;
    }

    let extraY = 0;
    let scale  = 1;

    if (rise.mode === "rising") {
      rise.progress = Math.min(1, rise.progress + delta / 0.8);
      extraY = easeOutCubic(rise.progress) * 0.45;
      if (rise.progress >= 1) rise.mode = "risen";
    } else if (rise.mode === "risen") {
      extraY = 0.45;
    } else if (rise.mode === "sniffling") {
      rise.progress = Math.min(1, rise.progress + delta / 1.0);
      if (rise.progress < 0.5) {
        extraY = 0.45 + Math.sin(rise.progress * Math.PI * 12) * 0.04;
      } else {
        extraY = 0.45;
        scale  = Math.max(0.001, 1 - (rise.progress - 0.5) / 0.5);
      }
      if (rise.progress >= 1) {
        rise.mode = "gone";
        mesh.count = 0;
        mesh.instanceMatrix.needsUpdate = true;
        return;
      }
    }

    mesh.count = 1;
    const a = selAnimRef.current;
    const floatY = a.baseY + floatBaseY + extraY + floatAmp * Math.sin(t * floatSpeed * Math.PI * 2);
    posVecRef.current.set(a.x, floatY, a.z);
    sclVecRef.current.setScalar(a.s * scale);
    m4Ref.current.compose(posVecRef.current, a.quat, sclVecRef.current);
    mesh.setMatrixAt(0, m4Ref.current);
    mesh.instanceMatrix.needsUpdate = true;
  });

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
      {/* floor 단계에서만 글로우 · 파티클 · 클릭 판정 · 조명 활성화 */}
      {phase === "floor" && (
        <>
          <FloorGlow
            pos={glowPos}
            glowScale={glowScale}
            pulseAmp={glowPulseAmp}
            pulseSpeed={glowPulseSpeed}
          />
          <FloorParticles pos={glowPos} />
          <FloorClickDetector worldPos={selectedWorldPos} clickRadius={clickRadius} />
          <pointLight
            position={[selectedWorldPos.x, selectedWorldPos.y + 1.8, selectedWorldPos.z]}
            intensity={spotIntensity}
            color="#fffaee"
            distance={3.5}
            decay={2}
          />
        </>
      )}
    </group>
  );
}
