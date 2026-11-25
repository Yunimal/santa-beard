"use client";
import { useMemo, useRef, useEffect, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { useControls, button } from "leva";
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
import { retryFetch } from "@/lib/networkUtils";
import { startMurmur, stopMurmur, setMurmurVolume, murmurParams } from "@/lib/murmurAudio";
import { setMurmurScreenPos, startMurmurEnvelope } from "@/lib/murmurOverlayStore";
import { onGlowFlashRequest } from "@/lib/floorHintSignal";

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
  // frustumCulled={false} + raycast={() => null} 이므로 bounding sphere/box 불필요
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

// ── 웅얼거림 스케줄러 (카메라 전환 중 시작, unmount시 페이드아웃) ─────────────────

const TRANS_DURATION_MS = 1500; // HomeClient 카메라 전환 시간 (ms)

function MurmurScheduler({ strandPos }: { strandPos: THREE.Vector3 }) {
  const {
    freqMin, freqMax, noteDurMs, noteRateHz,
    attackMs, releaseMs, pitchBendUp, noteDrift,
    phraseMin, phraseMax, pauseMin, pauseMax, volume,
    transStartPct, fadeInMs, fadeOutMs,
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
    transStartPct: { value: 40,   min: 0,    max: 100,  step: 5,    label: "시작 지점 (전환 %)" },
    fadeInMs:      { value: 2500, min: 200,  max: 5000, step: 100,  label: "페이드인 시간 ms" },
    fadeOutMs:     { value: 500,  min: 50,   max: 2000, step: 50,   label: "페이드아웃 시간 ms" },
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

  // 타이밍 값을 ref에 동기화 — setTimeout 콜백에서 최신값 읽기
  const timingRef = useRef({ transStartPct, fadeInMs, fadeOutMs });
  useEffect(() => {
    timingRef.current = { transStartPct, fadeInMs, fadeOutMs };
  }, [transStartPct, fadeInMs, fadeOutMs]);

  useEffect(() => {
    const delay = TRANS_DURATION_MS * timingRef.current.transStartPct / 100;
    const timer = setTimeout(() => {
      const { fadeInMs: fi } = timingRef.current;
      startMurmur(fi);
      startMurmurEnvelope(fi);
    }, delay);
    return () => {
      clearTimeout(timer);
      stopMurmur(timingRef.current.fadeOutMs);
    };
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

// ── 상수 ──────────────────────────────────────────────────────────────────────

const SEL_COLOR   = "#fffef4";
const SEL_EMISSIVE = "#ffd080";

// ── 단일 색칠 함수 ─────────────────────────────────────────────────────────────
// 바닥 수염의 색은 오직 이 함수에서만 칠함. 재질 color는 절대 건드리지 않음.

function paintFloorColors(
  normalMeshRefs:  { current: (THREE.InstancedMesh | null)[] },
  dimMeshRefs:     { current: (THREE.InstancedMesh | null)[] },
  redMeshRefs:     { current: (THREE.InstancedMesh | null)[] },
  greenMeshRefs:   { current: (THREE.InstancedMesh | null)[] },
  normalBuckets:   FloorStrand[][],
  dimBuckets:      FloorStrand[][],
  redBuckets:      FloorStrand[][],
  greenBuckets:    FloorStrand[][],
  normalMat:       THREE.MeshPhysicalMaterial,
  dimMat:          THREE.MeshPhysicalMaterial,
  redMat:          THREE.MeshPhysicalMaterial,
  greenMat:        THREE.MeshPhysicalMaterial,
): void {
  let nWhite = 0, nRed = 0, nGreen = 0;

  normalBuckets.forEach((bucket, bi) => {
    const mesh = normalMeshRefs.current[bi];
    if (!mesh) return;
    mesh.material = normalMat;
    fillInstancedMesh(mesh, bucket, MAX_PER_BUCKET);
    nWhite += bucket.length;
  });

  dimBuckets.forEach((bucket, bi) => {
    const mesh = dimMeshRefs.current[bi];
    if (!mesh) return;
    mesh.material = dimMat;
    fillInstancedMesh(mesh, bucket, MAX_DIM_BUCKET);
    nWhite += bucket.length;
  });

  redBuckets.forEach((bucket, bi) => {
    const mesh = redMeshRefs.current[bi];
    if (!mesh) return;
    mesh.material = redMat;
    fillInstancedMesh(mesh, bucket, MAX_DIM_BUCKET);
    nRed += bucket.length;
  });

  greenBuckets.forEach((bucket, bi) => {
    const mesh = greenMeshRefs.current[bi];
    if (!mesh) return;
    mesh.material = greenMat;
    fillInstancedMesh(mesh, bucket, MAX_DIM_BUCKET);
    nGreen += bucket.length;
  });

  devLog(`바닥 색칠: 흰 ${nWhite} / 빨강 ${nRed} / 초록 ${nGreen}`);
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

  // 서버 데이터 상태
  const [serverStrands, setServerStrands] = useState<FloorApiStrand[]>([]);
  const [floorDataLoaded, setFloorDataLoaded] = useState(false);
  const [detectorEnabled, setDetectorEnabled] = useState(false);
  const matchCalledRef = useRef(false);
  const prevServerStrandsRef = useRef<FloorApiStrand[]>([]);
  const networkRetryCount = useGameStore(s => s.networkRetryCount);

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
    floorBrightness,
  } = useControls("선택 수염", {
    glowScale:        { value: 1.5,    min: 0.3, max: 5.0,  step: 0.05,  label: "글로우 크기" },
    glowPulseAmp:     { value: 0.35,   min: 0,   max: 1.5,  step: 0.05,  label: "글로우 맥박폭" },
    glowPulseSpeed:   { value: 0.6,    min: 0.1, max: 3.0,  step: 0.1,   label: "글로우 맥박 속도" },
    emissiveBase:     { value: 2.5,    min: 0.5, max: 6.0,  step: 0.1,   label: "emissive 기본강도" },
    emissivePulseAmp: { value: 0.6,    min: 0,   max: 2.0,  step: 0.1,   label: "emissive 맥박폭" },
    floatAmp:         { value: 0.07,   min: 0,   max: 0.3,  step: 0.005, label: "둥둥 높이폭" },
    floatSpeed:       { value: 0.5,    min: 0.1, max: 2.0,  step: 0.05,  label: "둥둥 속도" },
    floatBaseY:       { value: 0.15,   min: 0,   max: 0.5,  step: 0.01,  label: "띄워진 높이" },
    spotIntensity:    { value: 2.0,    min: 0,   max: 10.0, step: 0.1,   label: "스포트라이트 강도" },
    clickRadius:      { value: 120,    min: 20,  max: 300,  step: 5,     label: "클릭 반경 (px)" },
    floorBrightness:  { value: 0.75,   min: 0.1, max: 1.0,  step: 0.05,  label: "floor 수염 밝기" },
  });

  // ── 서버 데이터 페치 (pulled/receipt/revisit 단계부터 미리 로드) ──────────────────
  useEffect(() => {
    if (floorDataLoaded) return;
    if (phase !== "pulled" && phase !== "receipt" && phase !== "floor" && phase !== "revisit") return;
    retryFetch("/api/floor")
      .then(r => {
        if (!r.ok) {
          devLog(`[네트워크] /api/floor / HTTP ${r.status}`);
          throw new Error(`HTTP ${r.status}`);
        }
        return r.json() as Promise<{ strands: FloorApiStrand[] }>;
      })
      .then((data) => {
        const strands = data.strands ?? [];
        prevServerStrandsRef.current = strands;
        setServerStrands(strands);
        setFloorDataLoaded(true);
      })
      .catch(() => {
        // 이전 데이터 있으면 그대로 보여줌 (흰색 초기화 금지)
        if (prevServerStrandsRef.current.length > 0) {
          setServerStrands(prevServerStrandsRef.current);
        } else {
          useGameStore.getState().setNetworkError();
        }
        setFloorDataLoaded(true);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, floorDataLoaded]);

  // ── 매칭 API (floor 단계 진입 시 1회) ────────────────────────────────────
  useEffect(() => {
    if (phase !== "floor" || matchCalledRef.current) return;
    matchCalledRef.current = true;
    const { wishId } = useGameStore.getState();
    const deviceId = getDeviceId();
    retryFetch("/api/match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device_id: deviceId, my_wish_id: wishId }),
    })
      .then(r => {
        if (!r.ok) {
          devLog(`[네트워크] /api/match / HTTP ${r.status}`);
          throw new Error(`HTTP ${r.status}`);
        }
        return r.json() as Promise<{ match: { id: number; text: string } | null; reason?: string }>;
      })
      .then((data) => {
        if (data.match) {
          setMatchedWish({ id: data.match.id, text: data.match.text, displayId: data.match.id });
        } else {
          // 서버가 명시적으로 "소원 없음"을 응답한 경우만 NoMatch 처리
          setNoMatch(data.reason);
        }
      })
      .catch(() => {
        // 네트워크/서버 오류 → "소원 없음"으로 처리하지 않음
        useGameStore.getState().setNetworkError();
      });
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

  // "다시 시도" 버튼 → 네트워크 재시도
  useEffect(() => {
    if (networkRetryCount === 0) return;
    setFloorDataLoaded(false);
    matchCalledRef.current = false;
  }, [networkRetryCount]);

  // ── 지오메트리 ────────────────────────────────────────────────────────────
  const geos = useMemo(
    () => CURL_LEVELS.map(c => buildFallingStrandGeo(0.5, c, floorLenMul, floorThickMul)),
    [floorLenMul, floorThickMul],
  );
  useEffect(() => () => { geos.forEach(g => g.dispose()); }, [geos]);

  // ── 소재 ─────────────────────────────────────────────────────────────────
  const normalMat = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: "#f4efe6", roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uBrightness = { value: mat.userData.targetBrightness ?? 1.0 };
      mat.userData.shader = shader;
      shader.fragmentShader = 'uniform float uBrightness;\n' + shader.fragmentShader.replace(
        '#include <output_fragment>',
        '#include <output_fragment>\ngl_FragColor.rgb *= uBrightness;',
      );
    };
    return mat;
  }, []);

  const dimMat = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: "#f4efe6", roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
      emissive: new THREE.Color("#e8a050"),
      emissiveIntensity: 0.4,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uBrightness = { value: mat.userData.targetBrightness ?? 1.0 };
      mat.userData.shader = shader;
      shader.fragmentShader = 'uniform float uBrightness;\n' + shader.fragmentShader.replace(
        '#include <output_fragment>',
        '#include <output_fragment>\ngl_FragColor.rgb *= uBrightness;',
      );
    };
    return mat;
  }, []);

  const redMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: "#D40004", roughness: 0.55, metalness: 0,
    clearcoat: 0.3, clearcoatRoughness: 0.4,
    emissive: new THREE.Color("#8b0002"),
    emissiveIntensity: 0.3,
  }), []);

  const greenMat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: "#1A8539", roughness: 0.55, metalness: 0,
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

  type CandyMode = "off" | "flash" | "steady" | "settling" | "settled";
  const candyRef = useRef<{ mode: CandyMode; flashProg: number }>({ mode: "off", flashProg: 0 });

  // ── floor/revisit 단계에서 나머지 수염 어둡게 (uBrightness uniform만 조절, color 불변) ───
  useEffect(() => {
    const dim = (phase === "floor" || phase === "revisit");
    const b = dim ? floorBrightness : 1.0;
    if (normalMat.userData.shader) normalMat.userData.shader.uniforms.uBrightness.value = b;
    else normalMat.userData.targetBrightness = b;
    if (dimMat.userData.shader) dimMat.userData.shader.uniforms.uBrightness.value = b;
    else dimMat.userData.targetBrightness = b;
  }, [phase, floorBrightness, normalMat, dimMat]);

  // ── 서버 데이터 → FloorStrand 배열 변환 (장식용 패딩 포함) ─────────────────
  const hillWidth = floorSpread * floorSpread * 0.89;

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
  const selectedDatumRef  = useRef<FloorStrand | null>(null);
  const hintFlashRef      = useRef<{ active: boolean; t: number }>({ active: false, t: 0 });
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

  useControls("바닥 메시 점검", {
    "메시 점검": button(() => {
      const groups: [string, { current: (THREE.InstancedMesh | null)[] }][] = [
        ["normal", normalMeshRefs],
        ["dim",    dimMeshRefs],
        ["red",    redMeshRefs],
        ["green",  greenMeshRefs],
      ];
      for (const [name, refs] of groups) {
        refs.current.forEach((mesh, i) => {
          if (!mesh) return;
          const r = mesh.boundingSphere?.radius ?? -1;
          const c = (mesh.material as THREE.MeshPhysicalMaterial).color?.getHexString() ?? "?";
          console.log(`[${name}/${i}] visible=${mesh.visible} count=${mesh.count} frustumCulled=${mesh.frustumCulled} bsRadius=${r.toFixed(3)} color=#${c}`);
        });
      }
      const sel = selectedMeshRef.current;
      if (sel) {
        const r = sel.boundingSphere?.radius ?? -1;
        const c = (sel.material as THREE.MeshPhysicalMaterial).color?.getHexString() ?? "?";
        console.log(`[selected] visible=${sel.visible} count=${sel.count} frustumCulled=${sel.frustumCulled} bsRadius=${r.toFixed(3)} color=#${c}`);
      }
    }),
  });

  // 지오메트리만 갱신 (재질은 paintFloorColors에서 관리)
  useEffect(() => {
    normalMeshRefs.current.forEach((mesh, i) => { if (mesh) mesh.geometry = geos[i]; });
    dimMeshRefs.current.forEach(   (mesh, i) => { if (mesh) mesh.geometry = geos[i]; });
    redMeshRefs.current.forEach(   (mesh, i) => { if (mesh) mesh.geometry = geos[i]; });
    greenMeshRefs.current.forEach( (mesh, i) => { if (mesh) mesh.geometry = geos[i]; });
    if (selectedMeshRef.current) selectedMeshRef.current.geometry = geos[selectedGeoIdx];
  }, [geos, selectedGeoIdx]);

  // 모든 바닥 색칠은 오직 이 effect 하나에서만 실행
  useEffect(() => {
    const t0 = performance.now();
    paintFloorColors(
      normalMeshRefs, dimMeshRefs, redMeshRefs, greenMeshRefs,
      normalBuckets, dimBuckets, redBuckets, greenBuckets,
      normalMat, dimMat, redMat, greenMat,
    );
    const ms = performance.now() - t0;
    devLog(`${ms > 16 ? '[렉]' : '[타이밍]'} paintFloorColors ${ms.toFixed(1)}ms`);
  }, [normalBuckets, dimBuckets, redBuckets, greenBuckets, normalMat, dimMat, redMat, greenMat]);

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
      phase !== "replied"
    ) {
      const m = riseRef.current.mode;
      if (m !== "sniffling" && m !== "gone") riseRef.current.mode = "idle";
    }
  }, [phase]);

  // sending_reply: selectedMat에 직접 캔디 색 적용 (재질 교체 없음)
  useEffect(() => {
    if (phase !== "sending_reply") return;
    if (candyRef.current.mode !== "off") return;
    const { selectedWish: sw } = useGameStore.getState();
    const found = serverStrands.find(s => s.id === sw?.id);
    const preview = found?.reply_color || ((sw?.id ?? 0) % 2 === 0 ? "red" : "green");
    const col = preview === "green" ? "#1A8539" : "#D40004";
    selectedMat.color.set(col);
    selectedMat.emissive.set(col);
    selectedMat.emissiveIntensity = 2.5;
    candyRef.current = { mode: "settling", flashProg: 0 };
    riseRef.current  = { mode: "settling", progress: 0 };
  }, [phase, selectedMat, serverStrands]);

  // replyReverted: 오류 시 캔디 되돌리기
  useEffect(() => {
    if (!replyReverted) return;
    candyRef.current = { mode: "off", flashProg: 0 };
    selectedMat.color.set(SEL_COLOR);
    selectedMat.emissive.set(SEL_EMISSIVE);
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
    selectedMat.color.set(SEL_COLOR);
    selectedMat.emissive.set(SEL_EMISSIVE);
  }, [mountKey, selectedMat]);

  // 바닥 힌트 → 선택 수염 반짝임 요청
  useEffect(() => onGlowFlashRequest(() => {
    hintFlashRef.current = { active: true, t: 0 };
  }), []);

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
        selectedMat.emissiveIntensity = 5.0 + Math.max(0, 1 - candy.flashProg) * 7;
        if (candy.flashProg >= 1) candy.mode = "settling";
      } else if (candy.mode === "steady") {
        selectedMat.emissiveIntensity = 4.5 + 0.5 * Math.sin(t * 2.5);
      } else if (candy.mode === "settling") {
        candy.flashProg = Math.min(1, candy.flashProg + delta / 0.3);
        selectedMat.emissiveIntensity = 2.5 * (1 - candy.flashProg) + 0.3 * candy.flashProg;
        if (candy.flashProg >= 1) {
          selectedMat.emissiveIntensity = 0.3;
          candy.mode = "settled";
        }
      } else {
        // settled
        selectedMat.emissiveIntensity = 0.3;
      }
    } else {
      selectedMat.color.set(SEL_COLOR);
      selectedMat.emissive.set(SEL_EMISSIVE);
      const baseIntensity = emissiveBase + emissivePulseAmp * Math.sin(t * 1.4);
      const riseNow = riseRef.current;
      if (riseNow.mode === "sniffling" && riseNow.progress > 0.5) {
        const fadeT = (riseNow.progress - 0.5) / 0.5;
        selectedMat.emissiveIntensity = baseIntensity * (1 - fadeT);
      } else {
        selectedMat.emissiveIntensity = baseIntensity;
      }
      // 힌트 반짝임: arch pulse (sin 한 주기)
      const hf = hintFlashRef.current;
      if (hf.active) {
        hf.t = Math.min(1, hf.t + delta / 0.55);
        selectedMat.emissiveIntensity += Math.sin(hf.t * Math.PI) * 5;
        if (hf.t >= 1) hf.active = false;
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
          frustumCulled={false}
          raycast={() => null}
        />
      ))}
      {/* 1단계: replies_given > 0 (은은한 글로우) */}
      {geos.map((geo, i) => (
        <instancedMesh
          key={`d${i}`}
          ref={el => { dimMeshRefs.current[i] = el; }}
          args={[geo, dimMat, MAX_DIM_BUCKET]}
          frustumCulled={false}
          raycast={() => null}
        />
      ))}
      {/* 답장받은 수염: 빨강 */}
      {geos.map((geo, i) => (
        <instancedMesh
          key={`r${i}`}
          ref={el => { redMeshRefs.current[i] = el; }}
          args={[geo, redMat, MAX_DIM_BUCKET]}
          frustumCulled={false}
          raycast={() => null}
        />
      ))}
      {/* 답장받은 수염: 초록 */}
      {geos.map((geo, i) => (
        <instancedMesh
          key={`g${i}`}
          ref={el => { greenMeshRefs.current[i] = el; }}
          args={[geo, greenMat, MAX_DIM_BUCKET]}
          frustumCulled={false}
          raycast={() => null}
        />
      ))}
      {/* 2단계: 선택된 수염 */}
      <instancedMesh
        ref={el => { selectedMeshRef.current = el; }}
        args={[geos[selectedGeoIdx], selectedMat, 1]}
        frustumCulled={false}
        raycast={() => null}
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
            {wish.reply_count > 0 && !readingMyWish && (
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
                    opacity: hasUnread ? 1 : 0.4,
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
