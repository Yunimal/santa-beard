"use client";
import React, { Suspense, useState, useEffect, useRef, useMemo } from "react";
import { Canvas, useThree, useFrame } from "@react-three/fiber";
import { OrbitControls, Environment } from "@react-three/drei";
import { useControls, button, Leva } from "leva";
import * as THREE from "three";
import { Santa, Expression } from "@/components/Santa";
import { BeardFloor, FLOOR_WORLD_Y } from "@/components/BeardFloor";
import { DevPanel } from "@/components/DevPanel";
import { GrabDebugOverlay } from "@/components/GrabDebugOverlay";
import { FloorMurmurOverlay } from "@/components/FloorMurmurOverlay";
import { LetterOverlay } from "@/components/LetterOverlay";
import { StrandInfoCard } from "@/components/StrandInfoCard";
import { WishReadOverlay } from "@/components/WishReadOverlay";
import { FinishOverlay } from "@/components/FinishOverlay";
import { ReplyLetterOverlay } from "@/components/ReplyLetterOverlay";
import { CrisisOverlay } from "@/components/CrisisOverlay";
import { HudStrand } from "@/components/HudStrand";
import { overlayStore } from "@/stores/overlayStore";
import { useGameStore, type GamePhase, type MyWishData } from "@/stores/gameStore";
import {
  getMyWishTokens,
  addOwnerToken,
  getReadReplyIds,
  clearMyWishes,
} from "@/lib/deviceId";
import { isDevMode, setDevKey, clearDevKey, devHeaders, devLog } from "@/lib/devMode";
import { isMuted, setMuted } from "@/lib/murmurAudio";

interface HomeClientProps {
  shareFrom?: number | null;
}

const easeInOut = (t: number) => t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;

function BlobShadow() {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0,   "rgba(0,0,0,0.42)");
    grad.addColorStop(0.4, "rgba(0,0,0,0.18)");
    grad.addColorStop(0.75,"rgba(0,0,0,0.05)");
    grad.addColorStop(1,   "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <mesh position={[0, -2.195, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[5, 5]} />
      <meshBasicMaterial
        map={texture}
        transparent
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-1}
      />
    </mesh>
  );
}

function applyFloorLimits(orb: THREE.EventDispatcher & Record<string, unknown>) {
  orb.minPolarAngle  = Math.PI / 6;
  orb.maxPolarAngle  = Math.PI / 2 + 0.2;
  orb.minAzimuthAngle = -Math.PI / 2;
  orb.maxAzimuthAngle =  Math.PI / 2;
  orb.minDistance    = 2;
  orb.maxDistance    = 8;
  orb.enablePan      = false;
}

function clearFloorLimits(orb: THREE.EventDispatcher & Record<string, unknown>) {
  orb.minPolarAngle   = 0;
  orb.maxPolarAngle   = Math.PI;
  orb.minAzimuthAngle = -Infinity;
  orb.maxAzimuthAngle =  Infinity;
  orb.minDistance     = 0;
  orb.maxDistance     = Infinity;
  orb.enablePan       = true;
}


// ── Canvas 밖 HUD: 당기기 상태 ───────────────────────────────────────────────
function PullerHUDDisplay() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const { pullState, pullStrandId, pullTension, pullDragDist, pullPopDist, lastPointerEvent } = overlayStore.get();
      const eventLabel = lastPointerEvent ? ` | 마지막 이벤트: ${lastPointerEvent}` : "";
      if (pullState === "idle") {
        el.style.display = lastPointerEvent ? "block" : "none";
        el.textContent = lastPointerEvent ? `idle${eventLabel}` : "";
        return;
      }
      el.style.display = "block";
      el.textContent = `#${pullStrandId} | 드래그 ${pullDragDist.toFixed(3)} / 거리 ${pullPopDist.toFixed(3)} / 장력 ${Math.round(pullTension * 100)}%${eventLabel}`;
    };
    update();
    return overlayStore.subscribe(update);
  }, []);
  return (
    <div ref={ref} style={{
      position: "fixed", top: 16, left: "50%", transform: "translateX(-50%)",
      background: "rgba(0,0,0,0.6)", color: "white",
      padding: "4px 12px", borderRadius: 6, fontSize: 13,
      fontFamily: "monospace", display: "none", zIndex: 1000, pointerEvents: "none",
    }} />
  );
}

// ── Canvas 밖 HUD: FPS / 가닥 수 ─────────────────────────────────────────────
function PerfHUDDisplay() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const { fps, strandCount, showStats, beardStateInfo } = overlayStore.get();
      el.style.display = showStats ? "block" : "none";
      el.textContent = `${fps} FPS | ${strandCount} strands${beardStateInfo ? `\n${beardStateInfo}` : ""}`;
    };
    update();
    return overlayStore.subscribe(update);
  }, []);
  return (
    <div ref={ref} style={{
      position: "fixed", bottom: 16, right: 16,
      background: "rgba(0,0,0,0.5)", color: "white",
      padding: "4px 8px", borderRadius: 4, fontSize: 12,
      fontFamily: "monospace", zIndex: 1000, pointerEvents: "none",
      whiteSpace: "pre",
    }} />
  );
}

// ── 바닥 탭 디버그 표시 ───────────────────────────────────────────────────────
function FloorTapDebugDisplay() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const { floorTapInfo } = overlayStore.get();
      el.style.display = floorTapInfo ? "block" : "none";
      el.textContent = floorTapInfo;
    };
    update();
    return overlayStore.subscribe(update);
  }, []);
  return (
    <div ref={ref} style={{
      position: "fixed", top: 52, left: "50%", transform: "translateX(-50%)",
      background: "rgba(0,0,0,0.6)", color: "#7fff7f",
      padding: "4px 12px", borderRadius: 6, fontSize: 13,
      fontFamily: "monospace", display: "none", zIndex: 1000, pointerEvents: "none",
    }} />
  );
}

// ── 답장 완료 밝기 토스트 ─────────────────────────────────────────────────────
const TEXT_SHADOW_CREAM = [
  "1px  1px 0 rgba(255,248,232,0.95)",
  "-1px -1px 0 rgba(255,248,232,0.95)",
  "1px -1px 0 rgba(255,248,232,0.95)",
  "-1px  1px 0 rgba(255,248,232,0.95)",
  "0 0 12px rgba(255,248,232,0.85)",
].join(", ");

function ReplyBrightnessToast({ textDurationMs }: { textDurationMs: number }) {
  const phase              = useGameStore((s) => s.phase);
  const brightnessIncrease = useGameStore((s) => s.brightnessIncrease);
  const [vis, setVis]     = useState(false);
  const [opacity, setOpacity] = useState(0);

  useEffect(() => {
    if (phase !== "strand_lit") {
      setOpacity(0);
      const t = setTimeout(() => setVis(false), 600);
      return () => clearTimeout(t);
    }
    setVis(true);
    setOpacity(0);
    const t1 = setTimeout(() => setOpacity(1), 500);
    const t2 = setTimeout(() => setOpacity(0), 500 + textDurationMs);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [phase, textDurationMs]);

  if (!vis) return null;

  const mainMsg = brightnessIncrease === 0
    ? "당신의 수염은 이미 가장 밝게 빛나고 있어요"
    : `내 수염이 ${brightnessIncrease ?? 30}% 더 밝아졌어요`;
  const showSub = brightnessIncrease !== 0;

  return (
    <div
      style={{
        position: "fixed",
        top: "12%",
        left: "50%",
        transform: "translateX(-50%)",
        fontSize: 17,
        fontWeight: 400,
        color: "#4a2f1e",
        textShadow: TEXT_SHADOW_CREAM,
        whiteSpace: "nowrap",
        zIndex: 500,
        pointerEvents: "none",
        fontFamily: "var(--font-letter), 'Gaegu', cursive",
        textAlign: "center",
        opacity,
        transition: "opacity 0.5s ease",
      }}
    >
      {mainMsg}
      {showSub && (
        <div style={{
          fontSize: 12,
          marginTop: 8,
          opacity: 0.8,
          textShadow: TEXT_SHADOW_CREAM,
        }}>
          다른 산타들이 내 소원을 더 쉽게 찾을 수 있어요
        </div>
      )}
    </div>
  );
}

// ── 매칭 없을 때 오버레이 ─────────────────────────────────────────────────────
const NO_MATCH_MESSAGES: Record<string, { main: string; sub: string }> = {
  no_wishes: { main: "아직 바닥에 다른 소원이 없어요.",       sub: "당신이 첫 번째 산타예요!" },
  all_full:  { main: "지금은 모든 소원에 산타가 다녀갔어요.", sub: "새 소원이 도착하면 당신을 기다릴게요" },
  all_seen:  { main: "당신은 이미 모든 소원을 만나봤어요.",   sub: "새 소원이 도착하면 다시 와주세요" },
};

function NoMatchOverlay() {
  const phase            = useGameStore((s) => s.phase);
  const noMatchAvailable = useGameStore((s) => s.noMatchAvailable);
  const noMatchReason    = useGameStore((s) => s.noMatchReason);
  const advanceToFinish  = useGameStore((s) => s.advanceToFinish);

  if (!noMatchAvailable || phase !== "floor") return null;

  const msg = NO_MATCH_MESSAGES[noMatchReason ?? "no_wishes"] ?? NO_MATCH_MESSAGES.no_wishes;

  return (
    <div
      onClick={advanceToFinish}
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 600,
        cursor: "pointer",
      }}
    >
      <div
        style={{
          background: "rgba(255,255,255,0.92)",
          padding: "20px 32px",
          borderRadius: 20,
          fontSize: 15,
          color: "#5a3e2b",
          boxShadow: "0 2px 20px rgba(0,0,0,0.1)",
          textAlign: "center",
          lineHeight: 1.7,
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
          maxWidth: "80vw",
        }}
      >
        {msg.main}<br />{msg.sub}
      </div>
    </div>
  );
}

// ── 리셋 시 LetterOverlay / WishReadOverlay 를 완전히 리마운트 ───────────────
function LetterOverlayMounted() {
  const mountKey = useGameStore((s) => s.mountKey);
  return <LetterOverlay key={mountKey} />;
}

function WishReadOverlayMounted() {
  const mountKey = useGameStore((s) => s.mountKey);
  return <WishReadOverlay key={mountKey} />;
}

// ── 소원 제출 후 "수염 뽑아주세요" 힌트 ─────────────────────────────────────
function PullHint() {
  const phase = useGameStore((s) => s.phase);
  type HintState = "hidden" | "visible" | "fading";
  const [state, setState] = useState<HintState>("hidden");

  useEffect(() => {
    if (phase !== "sent") {
      setState("hidden");
      return;
    }
    setState("visible");
    const t1 = setTimeout(() => setState("fading"), 2200);
    const t2 = setTimeout(() => setState("hidden"), 2600);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [phase]);

  if (state === "hidden") return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 500,
        pointerEvents: "none",
        transition: "opacity 0.4s",
        opacity: state === "visible" ? 1 : 0,
      }}
    >
      <div
        style={{
          fontSize: 16,
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
          color: "#5a3e2b",
          textShadow: "0 1px 10px rgba(255,251,234,0.95), 0 0 20px rgba(255,251,234,0.8)",
          letterSpacing: "0.02em",
        }}
      >
        이제 산타 수염을 하나 뽑아주세요
      </div>
    </div>
  );
}

// ── 카메라 컨트롤러 (Canvas 안에서만 useThree 사용 가능) ───────────────────
function CameraController({
  santaY,
  cameraYOffset,
  cameraZ,
  targetYOffset,
  cameraTilt,
  paintMode,
  floorCamX,
  floorCamY,
  floorCamZ,
  floorTargetY,
  beardZoomZ,
  beardZoomCamY,
  beardZoomTargetY,
  myWishCamY,
  myWishCamZOffset,
  myWishTargetY,
  myWishZoomDuration,
  cameraCmd,
}: {
  santaY: number;
  cameraYOffset: number;
  cameraZ: number;
  targetYOffset: number;
  cameraTilt: number;
  paintMode: boolean;
  floorCamX: number;
  floorCamY: number;
  floorCamZ: number;
  floorTargetY: number;
  beardZoomZ: number;
  beardZoomCamY: number;
  beardZoomTargetY: number;
  myWishCamY: number;
  myWishCamZOffset: number;
  myWishTargetY: number;
  myWishZoomDuration: number;
  cameraCmd: React.MutableRefObject<"floor" | "santa" | null>;
}) {
  const { camera, controls, size } = useThree();
  const phase = useGameStore((s) => s.phase);
  const prevPhaseRef = useRef<GamePhase>(phase);

  const transRef = useRef({
    active:      false,
    t:           0,
    fromPos:     new THREE.Vector3(),
    fromTarget:  new THREE.Vector3(),
    toPos:       new THREE.Vector3(),
    toTarget:    new THREE.Vector3(),
    dest:        "floor" as "floor" | "santa" | "beard" | "myWish",
    duration:    1.5,
  });

  const nudgeRef = useRef({
    active:     false,
    t:          0,
    fromTarget: new THREE.Vector3(),
    toTarget:   new THREE.Vector3(),
  });

  // 산타 카메라 초기 설정 (floor 관련 phase에서는 카메라를 건드리지 않음)
  useEffect(() => {
    if (
      phase === "floor" || phase === "revisit" ||
      phase === "reading" || phase === "replying" ||
      phase === "sending_reply" || phase === "strand_lit" || phase === "replied"
    ) return;
    if (!controls) return;
    const aspect = size.width / size.height;
    const responsiveZ = aspect >= 1 ? cameraZ : cameraZ / aspect;
    const tiltRad = (cameraTilt * Math.PI) / 180;
    const targetY = santaY + targetYOffset;
    const camY   = targetY + cameraYOffset + responsiveZ * Math.sin(tiltRad);
    const camZ   = responsiveZ * Math.cos(tiltRad);
    camera.position.set(0, camY, camZ);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const orb = controls as any;
    orb.target.set(0, targetY, 0);
    orb.update();
  }, [santaY, cameraYOffset, cameraZ, targetYOffset, cameraTilt, camera, controls, size, phase]);

  // floor/revisit 전환 시작 / replied 시 산타로 복귀
  useEffect(() => {
    if (!controls) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const orb = controls as any;
    const prevPhase = prevPhaseRef.current;
    prevPhaseRef.current = phase;

    const goToSanta = (duration = 1.5) => {
      clearFloorLimits(orb);
      nudgeRef.current.active = false;
      const tr = transRef.current;
      tr.fromPos.copy(camera.position);
      tr.fromTarget.copy(orb.target);
      const aspect = size.width / size.height;
      const responsiveZ = aspect >= 1 ? cameraZ : cameraZ / aspect;
      const tiltRad = (cameraTilt * Math.PI) / 180;
      const targetY = santaY + targetYOffset;
      const camY = targetY + cameraYOffset + responsiveZ * Math.sin(tiltRad);
      const camZ = responsiveZ * Math.cos(tiltRad);
      tr.toPos.set(0, camY, camZ);
      tr.toTarget.set(0, targetY, 0);
      tr.t = 0;
      tr.duration = duration;
      tr.dest = "santa";
      tr.active = true;
      orb.enabled = false;
    };

    if (phase === "floor" || phase === "revisit") {
      const tr = transRef.current;
      tr.fromPos.copy(camera.position);
      tr.fromTarget.copy(orb.target);
      tr.toPos.set(floorCamX, floorCamY, floorCamZ);
      tr.toTarget.set(0, floorTargetY, 0);
      tr.t = 0;
      tr.duration = 1.5;
      tr.dest = "floor";
      tr.active = true;
      nudgeRef.current.active = false;
      orb.enabled = false;
    } else if (phase === "sent") {
      // 소원 보낸 직후: 수염 쪽으로 1초 줌인
      clearFloorLimits(orb);
      nudgeRef.current.active = false;
      const tr = transRef.current;
      tr.fromPos.copy(camera.position);
      tr.fromTarget.copy(orb.target);
      tr.toPos.set(0, beardZoomCamY, beardZoomZ);
      tr.toTarget.set(0, beardZoomTargetY, 0);
      tr.t = 0;
      tr.duration = 1.0;
      tr.dest = "beard";
      tr.active = true;
      orb.enabled = false;
    } else if (prevPhase === "sent") {
      // 수염 뽑힌 뒤: 원래 산타 거리로 복귀
      goToSanta(1.0);
    } else if (phase === "replied") {
      goToSanta();
    } else if (phase === "sending_reply") {
      nudgeRef.current.active = false;
      orb.enabled = false;
    } else if (phase === "strand_lit") {
      // 내 수염 쪽으로 카메라 이동 (transRef, position + target 모두 움직임)
      nudgeRef.current.active = false;
      orb.enabled = false;
      const myPos = useGameStore.getState().myWishFloorPos;
      if (myPos) {
        devLog(`줌인 시작: 내 수염 (${myPos[0].toFixed(2)}, ${myPos[1].toFixed(2)}, ${myPos[2].toFixed(2)})`);
        const tr = transRef.current;
        tr.fromPos.copy(camera.position);
        tr.fromTarget.copy(orb.target);
        tr.toPos.set(myPos[0], FLOOR_WORLD_Y + myWishCamY, myPos[2] + myWishCamZOffset);
        tr.toTarget.set(myPos[0], FLOOR_WORLD_Y + myWishTargetY, myPos[2]);
        tr.t = 0;
        tr.duration = myWishZoomDuration;
        tr.dest = "myWish";
        tr.active = true;
      } else {
        devLog("줌인 실패: myWishFloorPos가 아직 없음");
        nudgeRef.current.active = false;
      }
    } else if (phase === "finish" && useGameStore.getState().strandDismissed) {
      goToSanta();
    } else if (
      (phase === "writing" || phase === "intro") &&
      (prevPhase === "revisit" || prevPhase === "floor")
    ) {
      // revisit/floor → writing 전환 시 산타로 카메라 복귀
      goToSanta();
    } else {
      clearFloorLimits(orb);
      nudgeRef.current.active = false;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // 전환 애니메이션 + 즉시 이동 버튼
  useFrame((_, delta) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const orb = controls as any;
    if (!orb) return;

    // 개발용 즉시 이동
    const cmd = cameraCmd.current;
    if (cmd) {
      cameraCmd.current = null;
      transRef.current.active = false;
      nudgeRef.current.active = false;
      if (cmd === "floor") {
        camera.position.set(floorCamX, floorCamY, floorCamZ);
        orb.target.set(0, floorTargetY, 0);
        applyFloorLimits(orb);
      } else {
        const aspect = size.width / size.height;
        const rZ = aspect >= 1 ? cameraZ : cameraZ / aspect;
        const tiltRad = (cameraTilt * Math.PI) / 180;
        const tY = santaY + targetYOffset;
        camera.position.set(0, tY + cameraYOffset + rZ * Math.sin(tiltRad), rZ * Math.cos(tiltRad));
        orb.target.set(0, tY, 0);
        clearFloorLimits(orb);
      }
      orb.enabled = true;
      orb.update();
      return;
    }

    // 전환 중 애니메이션
    const tr = transRef.current;
    if (tr.active) {
      tr.t = Math.min(1, tr.t + delta / tr.duration);
      const e = easeInOut(tr.t);
      camera.position.lerpVectors(tr.fromPos, tr.toPos, e);
      orb.target.lerpVectors(tr.fromTarget, tr.toTarget, e);
      orb.update();
      if (tr.t >= 1) {
        tr.active = false;
        if (tr.dest === "myWish") {
          // 연출 중 orb 재활성화 금지 — replied 전환 시 goToSanta()가 처리
          devLog("줌인 완료");
        } else {
          orb.enabled = true;
          if (tr.dest === "floor") {
            applyFloorLimits(orb);
            // 선택된 수염 쪽으로 카메라 살짝 당기기
            const selPos = useGameStore.getState().selectedFloorPos;
            if (selPos) {
              const nr = nudgeRef.current;
              nr.fromTarget.copy(orb.target);
              nr.toTarget.set(selPos[0] * 0.4, floorTargetY, selPos[2] * 0.4);
              nr.t = 0;
              nr.active = true;
            }
          }
          // "santa" / "beard" dest: floor limits 없음, orbit 자유롭게
        }
      }
      return;
    }

    // 선택된 수염 쪽 카메라 넛지
    const nr = nudgeRef.current;
    if (nr.active) {
      nr.t = Math.min(1, nr.t + delta / 0.9);
      const e = easeInOut(nr.t);
      orb.target.lerpVectors(nr.fromTarget, nr.toTarget, e);
      orb.update();
      if (nr.t >= 1) nr.active = false;
    }
  });

  return <OrbitControls makeDefault enabled={!paintMode} />;
}

// ── 소리 토글 버튼 ───────────────────────────────────────────────────────────
function SoundToggleButton() {
  const [muted, setMutedState] = useState(false);
  useEffect(() => { setMutedState(isMuted()); }, []);

  const toggle = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  };

  return (
    <button
      onClick={toggle}
      aria-label={muted ? "소리 켜기" : "소리 끄기"}
      style={{
        position: "fixed",
        top: 16,
        right: 16,
        zIndex: 450,
        width: 36,
        height: 36,
        borderRadius: "50%",
        border: "none",
        background: "rgba(255,255,255,0.78)",
        backdropFilter: "blur(4px)",
        boxShadow: "0 1px 6px rgba(0,0,0,0.12)",
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#5a3e2b",
        padding: 0,
        touchAction: "manipulation",
      }}
    >
      {muted ? (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
          <path d="M2 7H6L10 3V17L6 13H2V7Z" fill="currentColor" />
          <line x1="13" y1="7" x2="18" y2="13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <line x1="18" y1="7" x2="13" y2="13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
          <path d="M2 7H6L10 3V17L6 13H2V7Z" fill="currentColor" />
          <path d="M13 6.5C14 7.5 14.6 8.7 14.6 10C14.6 11.3 14 12.5 13 13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M15.5 4C17.3 5.8 18.3 7.8 18.3 10C18.3 12.2 17.3 14.2 15.5 16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )}
    </button>
  );
}

// ── 소원 crisis 오버레이 ─────────────────────────────────────────────────────
function WishCrisisOverlay() {
  const phase = useGameStore((s) => s.phase);
  if (phase !== "crisis") return null;
  return <CrisisOverlay />;
}

// ── 재방문: 답장 없을 때 (9-1) ────────────────────────────────────────────────
function RevisitNoReplyCard() {
  const phase              = useGameStore((s) => s.phase);
  const myWishes           = useGameStore((s) => s.myWishes);
  const restartFromWriting = useGameStore((s) => s.restartFromWriting);
  const [dismissed, setDismissed] = useState(false);

  if (phase !== "revisit") return null;
  if (dismissed) return null;
  if (myWishes.some((w) => w.reply_count > 0)) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: "14%",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 500,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 14,
        pointerEvents: "auto",
        width: "min(88vw, 360px)",
      }}
    >
      <div
        style={{
          background: "rgba(255,255,255,0.93)",
          padding: "16px 28px",
          borderRadius: 20,
          fontSize: 14,
          color: "#5a3e2b",
          textAlign: "center",
          lineHeight: 1.75,
          boxShadow: "0 2px 20px rgba(0,0,0,0.1)",
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
          width: "100%",
          boxSizing: "border-box" as const,
        }}
      >
        아직 당신의 산타가 오는 중이에요
        <br />
        소원을 또 빌겠습니까?
      </div>
      <div style={{ display: "flex", gap: 10, width: "100%" }}>
        <button
          onClick={restartFromWriting}
          style={{
            flex: 1,
            padding: "12px 0",
            borderRadius: 20,
            border: "none",
            background: "#c0392b",
            color: "white",
            fontSize: 14,
            fontWeight: 700,
            fontFamily: "var(--font-geist-sans), sans-serif",
            cursor: "pointer",
            touchAction: "manipulation",
          }}
        >
          예
        </button>
        <button
          onClick={() => setDismissed(true)}
          style={{
            flex: 1,
            padding: "12px 0",
            borderRadius: 20,
            border: "1.5px solid rgba(165,140,100,0.4)",
            background: "transparent",
            color: "#7a5c3f",
            fontSize: 14,
            fontFamily: "var(--font-geist-sans), sans-serif",
            cursor: "pointer",
            touchAction: "manipulation",
          }}
        >
          아니오
        </button>
      </div>
    </div>
  );
}

// ── strand_lit 중 탭 → 바로 다음으로 넘기기 ──────────────────────────────────
function StrandLitSkipArea() {
  const phase = useGameStore((s) => s.phase);
  if (phase !== "strand_lit") return null;
  return (
    <div
      onClick={() => useGameStore.getState().sendReply()}
      style={{ position: "fixed", inset: 0, zIndex: 495, cursor: "pointer" }}
    />
  );
}

// ── 메인 페이지 ──────────────────────────────────────────────────────────────
export function HomeClient({ shareFrom }: HomeClientProps) {
  const [expression, setExpression] = useState<Expression>("idle");
  const [paintMode, setPaintMode]   = useState(false);
  const [devMode, setDevMode]       = useState(false);

  const cameraCmd = useRef<"floor" | "santa" | null>(null);

  useControls("개발", {
    "처음부터 다시": button(() => useGameStore.getState().reset()),
    "바닥 보기":     button(() => { cameraCmd.current = "floor"; useGameStore.setState({ phase: "floor" }); }),
    "산타 보기":     button(() => { cameraCmd.current = "santa"; }),
    "내 소원 기록 지우기": button(() => {
      clearMyWishes();
      useGameStore.getState().reset();
    }),
  });

  const { pull2Threshold } = useControls("산타 반응", {
    pull2Threshold: { value: 0.6, min: 0, max: 1, step: 0.01, label: "pull2 기준값" },
  });
  const pull2ThresholdRef = useRef(pull2Threshold);
  useEffect(() => { pull2ThresholdRef.current = pull2Threshold; }, [pull2Threshold]);

  const phase = useGameStore((s) => s.phase);
  const enterRevisit = useGameStore((s) => s.enterRevisit);

  // ── URL ?w= / ?s= / ?dev= 처리 + 재방문 감지 (마운트 1회) ─────────────
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    // ?w= 처리 (내 소원 복귀 토큰)
    const wToken = params.get("w");
    if (wToken) {
      addOwnerToken(wToken);
      params.delete("w");
    }

    // ?s= 처리 (공유 링크로 들어온 경우)
    const sParam = params.get("s");
    if (sParam) {
      const sfId = parseInt(sParam, 10);
      if (!isNaN(sfId) && sfId > 0) {
        useGameStore.getState().setShareFrom(sfId);
      }
      params.delete("s");
    } else if (shareFrom && shareFrom > 0) {
      useGameStore.getState().setShareFrom(shareFrom);
    }

    // ?dev= 처리
    const devParam = params.get("dev");
    if (devParam === "off") {
      clearDevKey();
      params.delete("dev");
    } else if (devParam !== null) {
      const keyToVerify = devParam;
      params.delete("dev");
      fetch("/api/dev/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: keyToVerify }),
      })
        .then((r) => r.json())
        .then((data: { ok: boolean }) => {
          if (data.ok) {
            setDevKey(keyToVerify);
            setDevMode(true);
          }
        })
        .catch(() => {});
    }

    const newSearch = params.toString();
    window.history.replaceState(
      {},
      "",
      newSearch ? `${window.location.pathname}?${newSearch}` : window.location.pathname,
    );

    // 초기 dev mode 상태 설정
    setDevMode(isDevMode());

    // localStorage 토큰 확인 → 재방문 흐름
    const tokens = getMyWishTokens();
    if (tokens.length === 0) return;

    fetch("/api/my-wishes", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...devHeaders() },
      body: JSON.stringify({ tokens }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: { wishes: MyWishData[] }) => {
        if (data.wishes && data.wishes.length > 0) {
          const readIds = Array.from(getReadReplyIds());
          enterRevisit(data.wishes, readIds);
        }
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── sending_reply → 1.15초 뒤 strand_lit (편지 날아가는 동안 카메라 바닥 유지)
  useEffect(() => {
    if (phase !== "sending_reply") return;
    const t = setTimeout(() => useGameStore.getState().advanceToStrandLit(), 1150);
    return () => clearTimeout(t);
  }, [phase]);

  // strand_lit → replied: 500ms(시작 대기) + 문구 지속 + 400ms(여유)
  const { strandLitTextMs } = useControls("답장 연출", {
    strandLitTextMs: { value: 3000, min: 500, max: 8000, step: 500, label: "문구 지속 (ms)" },
  });
  const strandLitTextMsRef = useRef(strandLitTextMs);
  useEffect(() => { strandLitTextMsRef.current = strandLitTextMs; }, [strandLitTextMs]);

  useEffect(() => {
    if (phase !== "strand_lit") return;
    const delay = 500 + strandLitTextMsRef.current + 400;
    const t = setTimeout(() => useGameStore.getState().sendReply(), delay);
    return () => clearTimeout(t);
  }, [phase]);

  // "replied": 인자한 웃음 → 2.5초 뒤 마무리로
  useEffect(() => {
    if (phase !== "replied") return;
    setExpression("happy");
    const t1 = setTimeout(() => setExpression("idle"), 2000);
    const t2 = setTimeout(() => {
      devLog("마무리로 이동");
      useGameStore.getState().advanceToFinish();
    }, 2500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [phase]);

  // "finish" (내려놓기로 왔을 때): 산타 살짝 시무룩
  useEffect(() => {
    if (phase !== "finish") return;
    if (!useGameStore.getState().strandDismissed) return;
    setExpression("pull1");
    const t = setTimeout(() => setExpression("idle"), 2500);
    return () => clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    return overlayStore.subscribe(() => {
      // "replied" 중에는 happy 표정 보호
      if (useGameStore.getState().phase === "replied") return;
      const { pullState, pullTension } = overlayStore.get();
      if (pullState !== "grabbing") { setExpression("idle"); return; }
      if (pullTension <= 0) { setExpression("idle"); return; }
      setExpression(pullTension > pull2ThresholdRef.current ? "pull2" : "pull1");
    });
  }, []);

  const { santaY } = useControls("움직임", {
    santaY: { value: 4.35, min: -3, max: 8, step: 0.05, label: "Y 위치" },
  });

  const { cameraYOffset, cameraZ, targetYOffset, cameraTilt } = useControls("카메라", {
    cameraYOffset: { value: -0.20, min: -3, max: 3,  step: 0.05, label: "카메라 높이 보정" },
    cameraZ:       { value:  3.5,  min: 1,  max: 15, step: 0.1,  label: "카메라 거리" },
    targetYOffset: { value: -0.70, min: -3, max: 3,  step: 0.05, label: "바라보는 높이 보정" },
    cameraTilt:    { value:  11,   min: 0,  max: 30, step: 1,    label: "내려다보는 각도 (°)" },
  });

  const { floorCamX, floorCamY, floorCamZ, floorTargetY } = useControls("바닥 카메라", {
    floorCamX:    { value: 0,    min: -5, max: 5,  step: 0.1, label: "X" },
    floorCamY:    { value: 0.5,  min: -3, max: 5,  step: 0.1, label: "Y" },
    floorCamZ:    { value: 4.5,  min: 1,  max: 15, step: 0.1, label: "Z" },
    floorTargetY: { value: -2.0, min: -4, max: 0,  step: 0.1, label: "목표 Y" },
  });

  const { beardZoomZ, beardZoomCamY, beardZoomTargetY } = useControls("수염 줌인", {
    beardZoomZ:       { value: 2.7, min: 0.5, max: 6, step: 0.1, label: "거리 (Z)" },
    beardZoomCamY:    { value: 3.4, min: 0,   max: 8, step: 0.1, label: "카메라 높이 (Y)" },
    beardZoomTargetY: { value: 3.1, min: 0,   max: 8, step: 0.1, label: "목표 높이 (Y)" },
  });

  const { myWishCamY, myWishCamZOffset, myWishTargetY, myWishZoomDuration } = useControls("내 수염 줌인", {
    myWishCamY:         { value: 0.9,  min: 0.3,  max: 3.0, step: 0.1,  label: "카메라 높이 (바닥 위)" },
    myWishCamZOffset:   { value: 1.6,  min: 0.5,  max: 6.0, step: 0.1,  label: "앞 거리 (Z)" },
    myWishTargetY:      { value: 0.3,  min: -0.5, max: 1.5, step: 0.05, label: "바라보는 높이" },
    myWishZoomDuration: { value: 1.0,  min: 0.3,  max: 2.0, step: 0.1,  label: "줌인 시간 (s)" },
  });

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#fffbea", touchAction: "none", overflow: "hidden" }}>
      <Leva hidden={!devMode} />
      {devMode && <DevPanel expression={expression} onSelect={setExpression} />}
      <FloorMurmurOverlay />
      {devMode && <GrabDebugOverlay />}
      {devMode && <PullerHUDDisplay />}
      {devMode && <FloorTapDebugDisplay />}
      {devMode && <PerfHUDDisplay />}
      {devMode && (
        <div style={{
          position: "fixed", bottom: 4, left: 4,
          fontSize: 10, fontWeight: 700,
          color: "rgba(255,100,0,0.65)",
          fontFamily: "monospace",
          zIndex: 10000,
          pointerEvents: "none",
          letterSpacing: "0.08em",
        }}>DEV</div>
      )}
      <SoundToggleButton />
      <LetterOverlayMounted />
      <WishReadOverlayMounted />
      <NoMatchOverlay />
      <FinishOverlay />
      <RevisitNoReplyCard />
      <ReplyLetterOverlay />
      <WishCrisisOverlay />
      <PullHint />
      <StrandInfoCard />
      <StrandLitSkipArea />
      <ReplyBrightnessToast textDurationMs={strandLitTextMs} />
      <Canvas camera={{ position: [0, 0.5, 5] }}>
        <Environment preset="studio" />
        <Suspense fallback={null}>
          {/* [TEST] Float 일시 비활성화 — 클릭 판정 확인용 */}
          {/* <Float speed={1.5} floatIntensity={0.6} rotationIntensity={0} floatingRange={[-0.1, 0.1]}> */}
            <Santa
              expression={expression}
              onPaintModeChange={setPaintMode}
              santaY={santaY}
            />
          {/* </Float> */}
          <BeardFloor />
          <BlobShadow />
        </Suspense>
        <CameraController
          santaY={santaY}
          cameraYOffset={cameraYOffset}
          cameraZ={cameraZ}
          targetYOffset={targetYOffset}
          cameraTilt={cameraTilt}
          paintMode={paintMode}
          floorCamX={floorCamX}
          floorCamY={floorCamY}
          floorCamZ={floorCamZ}
          floorTargetY={floorTargetY}
          beardZoomZ={beardZoomZ}
          beardZoomCamY={beardZoomCamY}
          beardZoomTargetY={beardZoomTargetY}
          myWishCamY={myWishCamY}
          myWishCamZOffset={myWishCamZOffset}
          myWishTargetY={myWishTargetY}
          myWishZoomDuration={myWishZoomDuration}
          cameraCmd={cameraCmd}
        />
        <HudStrand />
      </Canvas>
    </div>
  );
}
