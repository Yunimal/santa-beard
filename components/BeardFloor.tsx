"use client";
import { useMemo, useRef, useEffect, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { useControls } from "leva";
import * as THREE from "three";
import { buildFallingStrandGeo } from "./beardGeometry";
import {
  seededStrandPos, seededFloat,
  type FloorStrand, type FloorStrandDatum,
} from "./floorData";
import { useGameStore, type GamePhase } from "@/stores/gameStore";
import { overlayStore } from "@/stores/overlayStore";
import { getDeviceId } from "@/lib/deviceId";
import { devLog } from "@/lib/devMode";
import { startMurmur, stopMurmur, setMurmurVolume, murmurParams } from "@/lib/murmurAudio";
import { setMurmurScreenPos } from "@/lib/murmurOverlayStore";

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export const FLOOR_WORLD_Y = -2.2;

const NUM_BUCKETS    = 8;
const MAX_PER_BUCKET = 300;
const MAX_DIM_BUCKET = 60;
const STRAND_SCALE   = 3;
const MIN_FLOOR_COUNT = 300; // 진짜 소원이 적으면 장식으로 채움

const CURL_LEVELS = Array.from({ length: NUM_BUCKETS }, (_, i) => i / (NUM_BUCKETS - 1));

interface FloorApiStrand {
  id: number;
  thickness: number;
  curl: number;
  reply_count: number;
  replies_given: number;
  reply_color: string;
}

// ── 헬퍼 ──────────────────────────────────────────────────────────────────────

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

// ── 빛나는 수염 화면 좌표 → HTML 오버레이 스토어에 전달 ───────────────────────

function GlowScreenPosReporter({ worldPos }: { worldPos: THREE.Vector3 }) {
  const { camera, size } = useThree();
  useEffect(() => () => setMurmurScreenPos(null), []);
  useFrame(() => {
    const v = worldPos.clone().project(camera);
    if (v.z > 1) { setMurmurScreenPos(null); return; }
    const x = ((v.x + 1) / 2) * size.width;
    const y = ((1 - v.y) / 2) * size.height;
    if (x < -60 || x > size.width + 60 || y < -60 || y > size.height + 60) {
      setMurmurScreenPos(null); return;
    }
    setMurmurScreenPos({ x, y });
  });
  return null;
}

// ── 웅얼거림 스케줄러 (mount시 2.9s 후 시작, unmount시 즉시 멈춤) ─────────────

function MurmurScheduler({ strandPos }: { strandPos: THREE.Vector3 }) {
  const {
    freqMin, freqMax, noteDurMs, noteRateHz,
    attackMs, releaseMs, pitchBendUp, noteDrift,
    phraseMin, phraseMax, pauseMin, pauseMax, volume,
  } = useControls("웅얼거림", {
    freqMin:      { value: 550,  min: 200,  max: 1200, step: 10,   label: "음역 최저 Hz" },
    freqMax:      { value: 780,  min: 300,  max: 1600, step: 10,   label: "음역 최고 Hz" },
    noteDurMs:    { value: 200,  min: 40,   max: 400,  step: 5,    label: "음 길이 ms" },
    noteRateHz:   { value: 7.5,  min: 3,    max: 16,   step: 0.5,  label: "초당 음 개수" },
    attackMs:     { value: 7,    min: 1,    max: 30,   step: 1,    label: "페이드인 ms" },
    releaseMs:    { value: 35,   min: 10,   max: 100,  step: 5,    label: "페이드아웃 ms" },
    pitchBendUp:  { value: 2.25, min: 0,    max: 4,    step: 0.25, label: "음 안 위로 휨 (반음)" },
    noteDrift:    { value: 2.0,  min: 0,    max: 6,    step: 0.25, label: "음간 변화 폭 (반음)" },
    phraseMin:    { value: 7,    min: 2,    max: 12,   step: 1,    label: "구절 최소 음절" },
    phraseMax:    { value: 13,   min: 3,    max: 18,   step: 1,    label: "구절 최대 음절" },
    pauseMin:     { value: 0.20, min: 0.05, max: 1.0,  step: 0.05, label: "쉬기 최소 s" },
    pauseMax:     { value: 0.80, min: 0.1,  max: 2.0,  step: 0.05, label: "쉬기 최대 s" },
    volume:       { value: 0.12, min: 0.01, max: 0.40, step: 0.01, label: "볼륨" },
  });

  useEffect(() => {
    murmurParams.freqMin            = freqMin;
    murmurParams.freqMax            = freqMax;
    murmurParams.noteDurMs          = noteDurMs;
    murmurParams.noteRateHz         = noteRateHz;
    murmurParams.attackMs           = attackMs;
    murmurParams.releaseMs          = releaseMs;
    murmurParams.pitchBendUp        = pitchBendUp;
    murmurParams.noteDriftSemitones = noteDrift;
    murmurParams.phraseNotesMin     = phraseMin;
    murmurParams.phraseNotesMax     = phraseMax;
    murmurParams.pauseMin           = pauseMin;
    murmurParams.pauseMax           = pauseMax;
  }, [freqMin, freqMax, noteDurMs, noteRateHz, attackMs, releaseMs,
      pitchBendUp, noteDrift, phraseMin, phraseMax, pauseMin, pauseMax]);

  useEffect(() => {
    const timer = setTimeout(() => startMurmur(), 2900);
    return () => { clearTimeout(timer); stopMurmur(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame(({ camera }) => {
    const dist    = camera.position.distanceTo(strandPos);
    const spatial = Math.max(0.4, Math.min(1.0, 1.0 / Math.max(1, dist * 0.35)));
    setMurmurVolume(volume * spatial);
  });

  return null;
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

  useFrame(() => {
    const v = worldPos.clone().project(camera);
    projRef.current.set(
      ((v.x + 1) / 2) * size.width,
      ((1 - v.y) / 2) * size.height,
    );
  });

  useEffect(() => {
    const canvas = gl.domElement;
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
        e.preventDefault();
        e.stopImmediatePropagation();
      } else {
        tapRef.active = false;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!tapRef.active || e.pointerId !== tapRef.pointerId) return;
      tapRef.active = false;
      if (Math.hypot(e.clientX - tapRef.x, e.clientY - tapRef.y) <= 10) {
        const { selectedWish, openSelectedWish } = useGameStore.getState();
        if (selectedWish) openSelectedWish(selectedWish);
      }
    };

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
  const selectedWish        = useGameStore(s => s.selectedWish);
  const noMatchAvailable    = useGameStore(s => s.noMatchAvailable);
  const openSelectedWish    = useGameStore(s => s.openSelectedWish);
  const setMatchedWish      = useGameStore(s => s.setMatchedWish);
  const setNoMatch          = useGameStore(s => s.setNoMatch);
  const wishId              = useGameStore(s => s.wishId);
  const myWishReplied       = useGameStore(s => s.myWishReplied);
  const myWishes            = useGameStore(s => s.myWishes);
  const readReplyIds        = useGameStore(s => s.readReplyIds);
  const readingMyWish       = useGameStore(s => s.readingMyWish);
  const openMyWishReply     = useGameStore(s => s.openMyWishReply);
  const replyReverted       = useGameStore(s => s.replyReverted);
  const setMyWishFloorPos   = useGameStore(s => s.setMyWishFloorPos);

  // 서버 데이터 상태
  const [serverStrands, setServerStrands] = useState<FloorApiStrand[]>([]);
  const [floorDataLoaded, setFloorDataLoaded] = useState(false);
  const [detectorEnabled, setDetectorEnabled] = useState(false);
  const matchCalledRef = useRef(false);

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

  // ── 서버 데이터 페치 (pulled/receipt/revisit 단계부터 미리 로드) ──────────────────
  useEffect(() => {
    if (floorDataLoaded) return;
    if (phase !== "pulled" && phase !== "receipt" && phase !== "floor" && phase !== "revisit") return;
    fetch("/api/floor")
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then((data: { strands: FloorApiStrand[] }) => {
        setServerStrands(data.strands ?? []);
        setFloorDataLoaded(true);
      })
      .catch(() => { setFloorDataLoaded(true); }); // 오류 시 장식용만 표시
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // ── 매칭 API (floor 단계 진입 시 1회) ────────────────────────────────────
  useEffect(() => {
    if (phase !== "floor" || matchCalledRef.current) return;
    matchCalledRef.current = true;
    const { wishId } = useGameStore.getState();
    const deviceId = getDeviceId();
    fetch("/api/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_id: deviceId, my_wish_id: wishId }),
    })
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then((data: { match: { id: number; text: string } | null; reason?: string }) => {
        if (data.match) {
          setMatchedWish({ id: data.match.id, text: data.match.text, displayId: data.match.id });
        } else {
          setNoMatch(data.reason);
        }
      })
      .catch(() => { setNoMatch(); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // 카메라 전환(1.5s)이 끝난 뒤에만 클릭 판정 활성화
  useEffect(() => {
    if (phase !== "floor") {
      setDetectorEnabled(false);
      return;
    }
    const t = setTimeout(() => setDetectorEnabled(true), 1600);
    return () => clearTimeout(t);
  }, [phase]);

  // 소원 또 빌기 시 상태 초기화
  useEffect(() => {
    if (mountKey === 0) return;
    setServerStrands([]);
    setFloorDataLoaded(false);
    setDetectorEnabled(false);
    matchCalledRef.current = false;
  }, [mountKey]);

  // ── 지오메트리 ────────────────────────────────────────────────────────────
  const geos = useMemo(
    () => CURL_LEVELS.map(c => buildFallingStrandGeo(0.5, c, floorLenMul, floorThickMul)),
    [floorLenMul, floorThickMul],
  );
  useEffect(() => () => { geos.forEach(g => g.dispose()); }, [geos]);

  // ── 소재 ─────────────────────────────────────────────────────────────────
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

  const redMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: "#D40004", roughness: 0.55, metalness: 0,
    clearcoat: 0.3, clearcoatRoughness: 0.4,
    emissive: new THREE.Color("#8b0002"),
    emissiveIntensity: 0.3,
  }), []);

  const greenMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: "#1D9641", roughness: 0.55, metalness: 0,
    clearcoat: 0.3, clearcoatRoughness: 0.4,
    emissive: new THREE.Color("#0e5c25"),
    emissiveIntensity: 0.3,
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

  // 내 소원 수염 소재 (따뜻한 오렌지-골드 글로우)
  const myWishMat = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: "#fffef4",
      roughness: 0.25, metalness: 0,
      clearcoat: 0.7, clearcoatRoughness: 0.15,
      emissive: new THREE.Color("#ff9b40"),
      emissiveIntensity: 1.8,
    });
    mat.toneMapped = false;
    return mat;
  }, []);

  useEffect(() => () => {
    normalMat.dispose(); dimMat.dispose();
    redMat.dispose(); greenMat.dispose();
    selectedMat.dispose(); myWishMat.dispose();
  }, [normalMat, dimMat, redMat, greenMat, selectedMat, myWishMat]);

  // 내 수염 반짝 소재 (strand_lit 연출용)
  const myWishFlashMat = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: "#f4efe6",
      roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
      emissive: new THREE.Color("#e8a050"),
      emissiveIntensity: 0.4,
      toneMapped: false,
    });
    return mat;
  }, []);
  useEffect(() => () => { myWishFlashMat.dispose(); }, [myWishFlashMat]);

  type MyWishFlashMode = "off" | "flashing" | "floating" | "landing" | "resting";
  const myWishFlashRef     = useRef<{ mode: MyWishFlashMode; flashProg: number; floatProg: number }>({ mode: "off", flashProg: 0, floatProg: 0 });
  const myWishFlashMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const myWishGlowRef      = useRef<THREE.Sprite | null>(null);
  const myWishLightRef     = useRef<THREE.PointLight | null>(null);
  const myWishAnimRef      = useRef({ s: 1, quat: new THREE.Quaternion(), baseY: FLOOR_WORLD_Y, x: 0, z: 0 });
  const myWishGlowTexture  = useMemo(() => makeGlowTexture(), []);
  useEffect(() => () => { myWishGlowTexture.dispose(); }, [myWishGlowTexture]);

  // 답장 수염 단색 소재
  const candyData = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      roughness: 0.5, metalness: 0,
      clearcoat: 0.5, clearcoatRoughness: 0.3,
      color: "#D40004",
      emissive: new THREE.Color("#D40004"),
      emissiveIntensity: 3.5,
      toneMapped: false,
    });
    return { mat };
  }, []);
  useEffect(() => () => { candyData.mat.dispose(); }, [candyData]);

  type CandyMode = "off" | "flash" | "steady" | "settling" | "settled";
  const candyRef = useRef<{ mode: CandyMode; flashProg: number }>({ mode: "off", flashProg: 0 });

  // ── floor/revisit/strand_lit 단계에서 나머지 수염 어둡게 ─────────────────────────
  // redMat/greenMat 색은 다른 로직에 의해 덮어써질 수 있으므로 항상 명시적으로 유지
  useEffect(() => {
    const dimC = (phase === "floor" || phase === "revisit" || phase === "strand_lit") ? dimColorFloor : "#f4efe6";
    normalMat.color.set(dimC);
    dimMat.color.set(dimC);
    redMat.color.set("#D40004");
    greenMat.color.set("#1D9641");
  }, [phase, normalMat, dimMat, dimColorFloor, redMat, greenMat]);

  // ── 서버 데이터 → FloorStrand 배열 변환 (장식용 패딩 포함) ─────────────────
  const hillWidth = floorSpread * floorSpread * 0.89;

  // 내 수염 위치 (wishId → 결정론적, hillWidth 선언 이후)
  const myWishPosDatum = useMemo(() => {
    if (!wishId) return null;
    return seededStrandPos(wishId, floorSpread, floorPeakH, hillWidth);
  }, [wishId, floorSpread, floorPeakH, hillWidth]);

  const myWishGeoIdx = useMemo(() => {
    if (!wishId) return 0;
    const curl = serverStrands.find(s => s.id === wishId)?.curl ?? 0.5;
    return Math.min(NUM_BUCKETS - 1, Math.floor(curl * NUM_BUCKETS));
  }, [wishId, serverStrands]);

  // 카메라 연출용 바닥 위치를 store에 저장
  useEffect(() => {
    if (!wishId || !myWishPosDatum) {
      if (wishId) devLog("내 수염 못 찾음: 위치 계산 실패 (wishId=" + wishId + ")");
      return;
    }
    const pos: [number, number, number] = [myWishPosDatum.x, FLOOR_WORLD_Y + myWishPosDatum.yOff, myWishPosDatum.z];
    devLog(`내 수염 위치: ${pos[0].toFixed(2)}, ${pos[1].toFixed(2)}, ${pos[2].toFixed(2)}`);
    setMyWishFloorPos(pos);
  }, [wishId, myWishPosDatum, setMyWishFloorPos]);

  // 내 수염 애니메이션 캐시 갱신
  useEffect(() => {
    if (!myWishPosDatum || !wishId) return;
    const thickness = serverStrands.find(s => s.id === wishId)?.thickness ?? 0.5;
    const s = STRAND_SCALE * (0.8 + thickness * 0.4);
    const quat = new THREE.Quaternion();
    quat.setFromEuler(new THREE.Euler(
      -Math.PI / 2 + myWishPosDatum.tiltX, myWishPosDatum.rotY, myWishPosDatum.tiltZ, "YXZ",
    ));
    myWishAnimRef.current = { s, quat, baseY: FLOOR_WORLD_Y + myWishPosDatum.yOff, x: myWishPosDatum.x, z: myWishPosDatum.z };
  }, [myWishPosDatum, wishId, serverStrands]);

  // strand_lit 진입/이탈 시 연출 상태 관리
  useEffect(() => {
    const flash = myWishFlashRef.current;
    if (phase === "strand_lit" && wishId) {
      myWishFlashRef.current = { mode: "flashing", flashProg: 0, floatProg: 0 };
    } else if (phase === "replied" || phase === "finish") {
      // 떠 있으면 내려앉기, 반짝 중이면 바로 내려앉기
      if (flash.mode === "floating" || flash.mode === "flashing") {
        myWishFlashRef.current = { ...flash, mode: "landing" };
      }
      // landing/resting 중이면 그대로 둠
    } else {
      myWishFlashRef.current = { mode: "off", flashProg: 0, floatProg: 0 };
    }
  }, [phase, wishId]);

  const allFloorStrands = useMemo<FloorStrand[]>(() => {
    // revisit 모드에서는 내 소원 수염을 별도로 렌더링하므로 중복 제거
    const myWishIdSet = new Set(phase === "revisit" ? myWishes.map(w => w.id) : []);

    const result: FloorStrand[] = serverStrands
      .filter(s => !myWishIdSet.has(s.id))
      .map(s => ({
        id: s.id,
        curl: s.curl,
        thickness: s.thickness,
        ...seededStrandPos(s.id, floorSpread, floorPeakH, hillWidth),
        category: s.reply_count > 0
          ? (s.reply_color === 'green' ? 'green' : 'red')
          : (s.replies_given > 0 || (myWishReplied && s.id === wishId)) ? 'dim' : 'normal',
      } as FloorStrand));

    // 300개 미만이면 장식용 수염으로 채움 (클릭 불가) — 시드 기반으로 위치 고정
    const toAdd = Math.max(0, MIN_FLOOR_COUNT - result.length);
    for (let i = 0; i < toAdd; i++) {
      const seedId = -(i + 1);
      result.push({
        id: seedId,
        curl:      seededFloat(seedId, 6),
        thickness: seededFloat(seedId, 7),
        ...seededStrandPos(seedId, floorSpread, floorPeakH, hillWidth),
        category: 'normal',
      });
    }

    return result;
  // mountKey 변경 시 장식용 위치 재생성
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverStrands, floorSpread, floorPeakH, hillWidth, mountKey, wishId, myWishReplied, phase, myWishes]);

  // ── 버킷 분류 + 선택 수염 ─────────────────────────────────────────────────
  const { normalBuckets, dimBuckets, redBuckets, greenBuckets, selectedDatum, selectedGeoIdx, selectedWorldPos } = useMemo(() => {
    // 선택된 수염: 매칭된 소원 ID로 찾기, 없으면 seeded 위치로 생성
    let sel: FloorStrand | null = null;
    if (selectedWish) {
      const found = allFloorStrands.find(s => s.id === selectedWish.id);
      sel = found ?? {
        id: selectedWish.id,
        curl: 0.5,
        thickness: 0.5,
        ...seededStrandPos(selectedWish.id, floorSpread, floorPeakH, hillWidth),
        category: 'normal' as const,
      };
    }

    const nBuckets: FloorStrand[][] = Array.from({ length: NUM_BUCKETS }, () => []);
    const dBuckets: FloorStrand[][] = Array.from({ length: NUM_BUCKETS }, () => []);
    const rBuckets: FloorStrand[][] = Array.from({ length: NUM_BUCKETS }, () => []);
    const gBuckets: FloorStrand[][] = Array.from({ length: NUM_BUCKETS }, () => []);

    for (const s of allFloorStrands) {
      if (s.id === sel?.id) continue;
      const bi = Math.min(NUM_BUCKETS - 1, Math.floor(s.curl * NUM_BUCKETS));
      if (s.category === 'dim')        dBuckets[bi].push(s);
      else if (s.category === 'red')   rBuckets[bi].push(s);
      else if (s.category === 'green') gBuckets[bi].push(s);
      else                             nBuckets[bi].push(s);
    }

    const selWorldPos = sel
      ? new THREE.Vector3(sel.x, FLOOR_WORLD_Y + sel.yOff, sel.z)
      : new THREE.Vector3(0, FLOOR_WORLD_Y, 0);
    const selGeoIdx = sel
      ? Math.min(NUM_BUCKETS - 1, Math.floor(sel.curl * NUM_BUCKETS))
      : 0;

    return {
      normalBuckets: nBuckets, dimBuckets: dBuckets,
      redBuckets: rBuckets, greenBuckets: gBuckets,
      selectedDatum: sel, selectedGeoIdx: selGeoIdx,
      selectedWorldPos: selWorldPos,
    };
  }, [allFloorStrands, selectedWish, floorSpread, floorPeakH, hillWidth]);

  // selectedDatum ref (useFrame 접근용)
  const selectedDatumRef = useRef<FloorStrand | null>(null);
  useEffect(() => { selectedDatumRef.current = selectedDatum; }, [selectedDatum]);

  // 카메라 넛지용 위치 갱신 (일반 floor)
  useEffect(() => {
    if (phase === "floor" && selectedDatum) {
      setSelectedFloorPos([selectedWorldPos.x, selectedWorldPos.y, selectedWorldPos.z]);
    }
  }, [phase, selectedDatum, selectedWorldPos, setSelectedFloorPos]);

  // revisit 모드: 읽지 않은 편지가 있는 내 소원 수염 쪽으로 카메라 넛지
  useEffect(() => {
    if (phase !== "revisit" || myWishes.length === 0) return;
    const readSet = new Set(readReplyIds);
    // 읽지 않은 답장이 있는 수염 → 없으면 첫 번째 수염
    const target =
      myWishes.find((w) => w.replies.some((r) => !readSet.has(r.id))) ?? myWishes[0];
    const pos = seededStrandPos(target.id, floorSpread, floorPeakH, hillWidth);
    setSelectedFloorPos([pos.x, FLOOR_WORLD_Y + pos.yOff, pos.z]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, myWishes, readReplyIds]);

  // 글로우 위치
  const glowPos = useMemo(
    () => selectedDatum
      ? new THREE.Vector3(selectedDatum.x, FLOOR_WORLD_Y + selectedDatum.yOff + floatBaseY, selectedDatum.z)
      : new THREE.Vector3(0, FLOOR_WORLD_Y + floatBaseY, 0),
    [selectedDatum, floatBaseY],
  );

  // ── InstancedMesh refs ────────────────────────────────────────────────────
  const normalMeshRefs  = useRef<Array<THREE.InstancedMesh | null>>(Array(NUM_BUCKETS).fill(null));
  const dimMeshRefs     = useRef<Array<THREE.InstancedMesh | null>>(Array(NUM_BUCKETS).fill(null));
  const redMeshRefs     = useRef<Array<THREE.InstancedMesh | null>>(Array(NUM_BUCKETS).fill(null));
  const greenMeshRefs   = useRef<Array<THREE.InstancedMesh | null>>(Array(NUM_BUCKETS).fill(null));
  const selectedMeshRef = useRef<THREE.InstancedMesh | null>(null);

  useEffect(() => {
    normalMeshRefs.current.forEach((mesh, i) => { if (mesh) mesh.geometry = geos[i]; });
    dimMeshRefs.current.forEach(   (mesh, i) => { if (mesh) mesh.geometry = geos[i]; });
    // selectedGeoIdx가 바뀌면(=selectedWish 세팅) selected mesh가 재생성되면서
    // R3F reconciler가 red/green 재질을 초기화할 수 있음 → 명시적으로 재적용
    redMeshRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      mesh.geometry = geos[i];
      (mesh as THREE.InstancedMesh).material = redMat;
      redMat.color.set("#D40004");
    });
    greenMeshRefs.current.forEach((mesh, i) => {
      if (!mesh) return;
      mesh.geometry = geos[i];
      (mesh as THREE.InstancedMesh).material = greenMat;
      greenMat.color.set("#1D9641");
    });
    if (selectedMeshRef.current) selectedMeshRef.current.geometry = geos[selectedGeoIdx];
  }, [geos, selectedGeoIdx, redMat, greenMat]);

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
    const count = redBuckets.reduce((sum, b) => sum + b.length, 0);
    redBuckets.forEach((bucket, bi) => {
      const mesh = redMeshRefs.current[bi];
      if (!mesh) return;
      (mesh as THREE.InstancedMesh).material = redMat;
      redMat.color.set("#D40004");
      fillInstancedMesh(mesh, bucket, MAX_DIM_BUCKET);
    });
    if (count > 0) devLog(`답장받은 수염 ${count}개 색칠됨 (빨강)`);
  }, [redBuckets, redMat]);

  useEffect(() => {
    const count = greenBuckets.reduce((sum, b) => sum + b.length, 0);
    greenBuckets.forEach((bucket, bi) => {
      const mesh = greenMeshRefs.current[bi];
      if (!mesh) return;
      (mesh as THREE.InstancedMesh).material = greenMat;
      greenMat.color.set("#1D9641");
      fillInstancedMesh(mesh, bucket, MAX_DIM_BUCKET);
    });
    if (count > 0) devLog(`답장받은 수염 ${count}개 색칠됨 (초록)`);
  }, [greenBuckets, greenMat]);

  // ── 선택 수염 애니메이션용 캐시 ───────────────────────────────────────────
  const selAnimRef = useRef({ s: 1, quat: new THREE.Quaternion(), baseY: FLOOR_WORLD_Y, x: 0, z: 0 });
  const m4Ref      = useRef(new THREE.Matrix4());
  const posVecRef  = useRef(new THREE.Vector3());
  const sclVecRef  = useRef(new THREE.Vector3());

  type RiseMode = "idle" | "rising" | "risen" | "sniffling" | "gone" | "settling" | "settled";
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

  // sending_reply: 보내기 버튼 클릭 즉시 캔디 색 적용 + 0.3초 착지
  useEffect(() => {
    if (phase !== "sending_reply") return;
    if (candyRef.current.mode !== "off") return; // 이미 적용됨
    const { selectedWish: sw } = useGameStore.getState();
    const found = serverStrands.find(s => s.id === sw?.id);
    // reply_color가 있으면 사용, 없으면 id 기반 결정적 랜덤
    const preview = found?.reply_color || ((sw?.id ?? 0) % 2 === 0 ? "red" : "green");
    const col = preview === "green" ? "#1D9641" : "#D40004";
    candyData.mat.color.set(col);
    candyData.mat.emissive.set(col);
    candyData.mat.emissiveIntensity = 2.5;
    candyRef.current = { mode: "settling", flashProg: 0 };
    riseRef.current  = { mode: "settling", progress: 0 };
    const mesh = selectedMeshRef.current;
    if (mesh) (mesh as THREE.InstancedMesh).material = candyData.mat;
  }, [phase, candyData, serverStrands]);

  // strand_lit: 서버 응답 색으로 보정 (sending_reply 미리보기와 다를 경우)
  useEffect(() => {
    if (phase !== "strand_lit") return;
    const { replyColor } = useGameStore.getState();
    const col = replyColor === "green" ? "#1D9641" : "#D40004";
    candyData.mat.color.set(col);
    candyData.mat.emissive.set(col);
    if (candyRef.current.mode === "off") {
      // sending_reply useEffect가 미처 실행되지 않은 경우 여기서 적용
      candyData.mat.emissiveIntensity = 2.5;
      candyRef.current = { mode: "settling", flashProg: 0 };
      riseRef.current  = { mode: "settling", progress: 0 };
      const mesh = selectedMeshRef.current;
      if (mesh) (mesh as THREE.InstancedMesh).material = candyData.mat;
    }
  }, [phase, candyData]);

  // replyReverted: 오류 시 캔디 되돌리기
  useEffect(() => {
    if (!replyReverted) return;
    candyRef.current = { mode: "off", flashProg: 0 };
    const mesh = selectedMeshRef.current;
    if (mesh) (mesh as THREE.InstancedMesh).material = selectedMat;
    riseRef.current = { mode: "risen", progress: 1 };
  }, [replyReverted, selectedMat]);

  useEffect(() => {
    if (!strandDismissed) return;
    riseRef.current = { mode: "sniffling", progress: 0 };
  }, [strandDismissed]);

  useEffect(() => {
    if (mountKey === 0) return;
    candyRef.current = { mode: "off", flashProg: 0 };
    riseRef.current  = { mode: "idle", progress: 0 };
    myWishFlashRef.current = { mode: "off", flashProg: 0, floatProg: 0 };
    const mesh = selectedMeshRef.current;
    if (mesh) (mesh as THREE.InstancedMesh).material = selectedMat;
  }, [mountKey, selectedMat]);

  useEffect(() => {
    if (!selectedDatum) return;
    const d = selectedDatum;
    const s = STRAND_SCALE * (0.8 + d.thickness * 0.4);
    const quat = new THREE.Quaternion();
    quat.setFromEuler(new THREE.Euler(-Math.PI / 2 + d.tiltX, d.rotY, d.tiltZ, "YXZ"));
    selAnimRef.current = { s, quat, baseY: FLOOR_WORLD_Y + d.yOff, x: d.x, z: d.z };
  }, [selectedDatum]);

  // ── 2단계 수염 프레임 애니메이션 ─────────────────────────────────────────
  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const candy = candyRef.current;

    if (candy.mode !== "off") {
      if (candy.mode === "flash") {
        candy.flashProg = Math.min(1, candy.flashProg + delta / 0.4);
        candyData.mat.emissiveIntensity = 5.0 + Math.max(0, 1 - candy.flashProg) * 7;
        if (candy.flashProg >= 1) candy.mode = "settling";
      } else if (candy.mode === "steady") {
        candyData.mat.emissiveIntensity = 4.5 + 0.5 * Math.sin(t * 2.5);
      } else if (candy.mode === "settling") {
        candy.flashProg = Math.min(1, candy.flashProg + delta / 0.3);
        candyData.mat.emissiveIntensity = 2.5 * (1 - candy.flashProg) + 0.3 * candy.flashProg;
        if (candy.flashProg >= 1) {
          candyData.mat.emissiveIntensity = 0.3;
          candy.mode = "settled";
        }
      } else {
        // settled
        candyData.mat.emissiveIntensity = 0.3;
      }
    } else {
      selectedMat.emissive.set("#ffd080");
      const baseIntensity = emissiveBase + emissivePulseAmp * Math.sin(t * 1.4);
      const riseNow = riseRef.current;
      if (riseNow.mode === "sniffling" && riseNow.progress > 0.5) {
        const fadeT = (riseNow.progress - 0.5) / 0.5;
        selectedMat.emissiveIntensity = baseIntensity * (1 - fadeT);
      } else {
        selectedMat.emissiveIntensity = baseIntensity;
      }
    }

    const mesh = selectedMeshRef.current;
    if (!mesh) return;

    // 선택된 수염이 없으면 숨김
    if (!selectedDatumRef.current) {
      mesh.count = 0;
      mesh.instanceMatrix.needsUpdate = true;
      return;
    }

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
    } else if (rise.mode === "settling") {
      rise.progress = Math.min(1, rise.progress + delta / 0.3);
      extraY = 0.45 * (1 - easeOutCubic(rise.progress));
      if (rise.progress >= 1) {
        rise.mode = "settled";
        extraY = 0;
      }
    } else if (rise.mode === "settled") {
      extraY = 0;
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

    // ── 내 수염 반짝/둥둥 애니메이션 (strand_lit 연출) ─────────────────────
    const MY_FLOAT_H   = 0.30;
    const MY_FLOAT_AMP = 0.05;
    const MY_FLOAT_SPD = 0.5;

    const myFlash     = myWishFlashRef.current;
    const myFlashMesh = myWishFlashMeshRef.current;
    const myGlow      = myWishGlowRef.current;
    const myLight     = myWishLightRef.current;

    if (myFlash.mode !== "off") {
      const wa = myWishAnimRef.current;
      let myFloatY  = 0;
      let meshScale = wa.s;

      if (myFlash.mode === "flashing") {
        // 떠오르기 (0.5s)
        myFlash.floatProg = Math.min(1, myFlash.floatProg + delta / 0.5);
        myFloatY = easeOutCubic(myFlash.floatProg) * MY_FLOAT_H;
        // 반짝: 0.4→8.0 (0~0.15구간), 8.0→0.4 (0.15~1.0구간) 총 1.0s
        myFlash.flashProg = Math.min(1, myFlash.flashProg + delta / 1.0);
        const fp = myFlash.flashProg;
        if (fp < 0.15) {
          const r = fp / 0.15;
          myWishFlashMat.emissiveIntensity = 0.4 + r * 7.6;
          meshScale = wa.s * (1 + r * 0.35);
        } else {
          const r = (fp - 0.15) / 0.85;
          myWishFlashMat.emissiveIntensity = 8.0 * (1 - r) + 0.4 * r;
          meshScale = wa.s * (1.35 - r * 0.35);
        }
        if (myFlash.flashProg >= 1) {
          myFlash.mode      = "floating";
          myFlash.floatProg = 1;
          myWishFlashMat.emissiveIntensity = 0.4;
        }
      } else if (myFlash.mode === "floating") {
        myFloatY = MY_FLOAT_H + MY_FLOAT_AMP * Math.sin(t * MY_FLOAT_SPD * Math.PI * 2);
        myWishFlashMat.emissiveIntensity = 0.4;
      } else if (myFlash.mode === "landing") {
        myFlash.floatProg = Math.max(0, myFlash.floatProg - delta / 0.5);
        myFloatY = easeOutCubic(myFlash.floatProg) * MY_FLOAT_H;
        myWishFlashMat.emissiveIntensity = 0.4;
        if (myFlash.floatProg <= 0) myFlash.mode = "resting";
      } else { // resting
        myFloatY = 0;
        myWishFlashMat.emissiveIntensity = 0.4;
      }

      if (myFlashMesh) {
        posVecRef.current.set(wa.x, wa.baseY + myFloatY, wa.z);
        sclVecRef.current.setScalar(meshScale);
        m4Ref.current.compose(posVecRef.current, wa.quat, sclVecRef.current);
        myFlashMesh.setMatrixAt(0, m4Ref.current);
        myFlashMesh.instanceMatrix.needsUpdate = true;
        myFlashMesh.count = 1;
      }
      // 글로우 스프라이트: flashing/floating/landing 중에만 (resting은 꺼짐)
      if (myGlow) {
        if (myFlash.mode !== "resting") {
          myGlow.position.set(wa.x, wa.baseY + myFloatY - 0.05, wa.z);
          myGlow.scale.setScalar(1.3 + 0.2 * Math.sin(t * 0.6 * Math.PI * 2));
          myGlow.visible = true;
        } else {
          myGlow.visible = false;
        }
      }
      // 스포트라이트: flashing/floating/landing 중에만
      if (myLight) {
        if (myFlash.mode !== "resting") {
          myLight.position.set(wa.x, wa.baseY + myFloatY + 2.2, wa.z);
          myLight.visible = true;
        } else {
          myLight.visible = false;
        }
      }
    } else {
      if (myFlashMesh) {
        myFlashMesh.count = 0;
        myFlashMesh.instanceMatrix.needsUpdate = true;
      }
      if (myGlow)  myGlow.visible  = false;
      if (myLight) myLight.visible = false;
    }
  });

  // ── JSX ──────────────────────────────────────────────────────────────────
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
      {/* 1단계: replies_given > 0 (은은한 글로우) */}
      {geos.map((geo, i) => (
        <instancedMesh
          key={`d${i}`}
          ref={el => { dimMeshRefs.current[i] = el; }}
          args={[geo, dimMat, MAX_DIM_BUCKET]}
          raycast={() => null}
        />
      ))}
      {/* 답장받은 수염: 빨강 */}
      {geos.map((geo, i) => (
        <instancedMesh
          key={`r${i}`}
          ref={el => { redMeshRefs.current[i] = el; }}
          args={[geo, redMat, MAX_DIM_BUCKET]}
          raycast={() => null}
        />
      ))}
      {/* 답장받은 수염: 초록 */}
      {geos.map((geo, i) => (
        <instancedMesh
          key={`g${i}`}
          ref={el => { greenMeshRefs.current[i] = el; }}
          args={[geo, greenMat, MAX_DIM_BUCKET]}
          raycast={() => null}
        />
      ))}
      {/* 2단계: 선택된 수염 */}
      <instancedMesh
        ref={el => { selectedMeshRef.current = el; }}
        args={[geos[selectedGeoIdx], selectedMat, 1]}
        raycast={() => null}
      />
      {/* strand_lit: 내 수염 반짝 (flash mesh) */}
      <instancedMesh
        key={`myWishFlash-${myWishGeoIdx}`}
        ref={el => { myWishFlashMeshRef.current = el; }}
        args={[geos[myWishGeoIdx], myWishFlashMat, 1]}
        raycast={() => null}
      />
      {/* strand_lit: 내 수염 글로우 스프라이트 (useFrame이 위치/가시성 제어) */}
      <sprite ref={el => { myWishGlowRef.current = el; }} visible={false}>
        <spriteMaterial
          map={myWishGlowTexture}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          opacity={0.9}
        />
      </sprite>
      {/* strand_lit: 내 수염 스포트라이트 (useFrame이 위치/가시성 제어) */}
      <pointLight
        ref={(el: THREE.PointLight | null) => { myWishLightRef.current = el; }}
        color="#ffd070"
        intensity={3.0}
        distance={3.5}
        decay={2}
        visible={false}
      />
      {/* revisit 모드: 내 소원 수염 (오렌지 글로우) + 편지 봉투 */}
      {phase === "revisit" && myWishes.map((wish) => {
        const pd = seededStrandPos(wish.id, floorSpread, floorPeakH, hillWidth);
        const geoIdx = Math.min(NUM_BUCKETS - 1, Math.floor(wish.curl * NUM_BUCKETS));
        const s = STRAND_SCALE * (0.8 + wish.thickness * 0.4);
        const euler = new THREE.Euler(-Math.PI / 2 + pd.tiltX, pd.rotY, pd.tiltZ, "YXZ");
        const readSet = new Set(readReplyIds);
        const hasUnread = wish.replies.some((r) => !readSet.has(r.id));

        return (
          <group key={`myWish-${wish.id}`}>
            <mesh
              geometry={geos[geoIdx]}
              material={myWishMat}
              position={[pd.x, FLOOR_WORLD_Y + pd.yOff, pd.z]}
              rotation={euler}
              scale={[s, s, s]}
            />
            {wish.reply_count > 0 && readingMyWish?.id !== wish.id && (
              <Html
                position={[pd.x, FLOOR_WORLD_Y + pd.yOff + 0.38, pd.z]}
                center
                style={{ pointerEvents: "auto" }}
              >
                <div
                  onClick={() => openMyWishReply(wish)}
                  style={{
                    width: 30,
                    height: 22,
                    background: "#f5f0e0",
                    border: "1.5px solid rgba(165,130,80,0.6)",
                    borderRadius: 3,
                    cursor: "pointer",
                    animation: hasUnread
                      ? "envelopeBounce 0.5s ease-in-out infinite alternate"
                      : "none",
                    boxShadow: hasUnread
                      ? "0 2px 10px rgba(255,180,60,0.7)"
                      : "0 1px 4px rgba(0,0,0,0.18)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                    color: "rgba(140,100,50,0.7)",
                    userSelect: "none",
                    WebkitUserSelect: "none",
                  }}
                >
                  ✉
                </div>
              </Html>
            )}
          </group>
        );
      })}

      {/* floor 단계 + 매칭된 소원 있을 때 글로우 · 파티클 · 웅얼거림 */}
      {phase === "floor" && selectedDatum && !noMatchAvailable && (
        <>
          <FloorGlow
            pos={glowPos}
            glowScale={glowScale}
            pulseAmp={glowPulseAmp}
            pulseSpeed={glowPulseSpeed}
          />
          <GlowScreenPosReporter worldPos={glowPos} />
          <MurmurScheduler strandPos={selectedWorldPos} />
          <pointLight
            position={[selectedWorldPos.x, selectedWorldPos.y + 1.8, selectedWorldPos.z]}
            intensity={spotIntensity}
            color="#fffaee"
            distance={3.5}
            decay={2}
          />
          {/* 클릭 판정은 카메라 전환(1.5s) 완료 후에만 활성화 */}
          {detectorEnabled && (
            <FloorClickDetector worldPos={selectedWorldPos} clickRadius={clickRadius} />
          )}
        </>
      )}
    </group>
  );
}
