"use client";
import React, { Suspense, useState, useEffect, useRef, useMemo } from "react";
import { Canvas, useThree, useFrame } from "@react-three/fiber";
import { OrbitControls, Environment } from "@react-three/drei";
import { useControls, button, folder, Leva } from "leva";
import * as THREE from "three";
import { useFontReady } from "@/lib/useFontReady";
import { Santa, Expression } from "@/components/Santa";
import { BeardFloor } from "@/components/BeardFloor";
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
import { PullCoachOverlay } from "@/components/PullCoachOverlay";
import { FloorHintOverlay } from "@/components/FloorHintOverlay";
import { ReplyRevealHud } from "@/components/ReplyRevealHud";
import { ReplyRevealOverlay } from "@/components/ReplyRevealOverlay";
import { revealParams, isRevealPending } from "@/lib/replyRevealStore";
import { overlayStore } from "@/stores/overlayStore";
import { useGameStore, type GamePhase, type MyWishData } from "@/stores/gameStore";
import {
  getMyWishTokens,
  addOwnerToken,
  getReadReplyIds,
  clearMyWishes,
} from "@/lib/deviceId";
import { isDevMode, setDevKey, clearDevKey, devHeaders, devLog } from "@/lib/devMode";
import { retryFetch } from "@/lib/networkUtils";
import { isMuted, setMuted, unlockAudio } from "@/lib/murmurAudio";
import { playHappyDing, playTick, playDismissSad, playCashierChime, sfxParams } from "@/lib/sfxAudio";
import { startBgMusic, stopBgMusic, resumeBgMusic, setBgMusicVolume, setBgMusicEnabled, setBgTempoMultiplier } from "@/lib/bgMusic";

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

// ── 네트워크 에러 오버레이 ────────────────────────────────────────────────────
function NetworkErrorOverlay() {
  const networkError         = useGameStore((s) => s.networkError);
  const triggerNetworkRetry  = useGameStore((s) => s.triggerNetworkRetry);
  const phase                = useGameStore((s) => s.phase);

  if (!networkError || (phase !== "floor" && phase !== "revisit")) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 600,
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
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
        }}
      >
        <span>연결이 불안정해요</span>
        <button
          onPointerDown={() => playTick()}
          onClick={triggerNetworkRetry}
          style={{
            padding: "8px 24px",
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
          다시 시도
        </button>
      </div>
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
      onPointerDown={() => playTick()}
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
  cameraCmd,
  dismissCamSecRef,
  onFloorArrived,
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
  cameraCmd: React.MutableRefObject<"floor" | "santa" | null>;
  dismissCamSecRef: React.MutableRefObject<number>;
  onFloorArrived: React.MutableRefObject<(() => void) | null>;
}) {
  const { camera, controls, size } = useThree();
  const phase = useGameStore((s) => s.phase);
  const prevPhaseRef = useRef<GamePhase>(phase);
  // 연출 완료 후 goToSanta 를 외부에서 호출하기 위한 ref
  const goToSantaRef = useRef<(duration?: number) => void>(() => {});

  const transRef = useRef({
    active:      false,
    t:           0,
    fromPos:     new THREE.Vector3(),
    fromTarget:  new THREE.Vector3(),
    toPos:       new THREE.Vector3(),
    toTarget:    new THREE.Vector3(),
    dest:        "floor" as "floor" | "santa" | "beard",
    duration:    1.5,
  });

  const nudgeRef = useRef({
    active:     false,
    t:          0,
    fromTarget: new THREE.Vector3(),
    toTarget:   new THREE.Vector3(),
  });

  // 산타 카메라 초기 설정 (floor 관련 phase 및 dismissing에서는 카메라를 건드리지 않음)
  useEffect(() => {
    if (
      phase === "floor" || phase === "revisit" ||
      phase === "reading" || phase === "replying" ||
      phase === "sending_reply" || phase === "replied" ||
      phase === "dismissing"
    ) {
      if (phase === "dismissing") devLog("[내려놓기 방해] 카메라 순간이동 차단");
      return;
    }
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
    // 연출 완료 콜백에서 사용하기 위해 최신 클로저를 ref에 저장
    goToSantaRef.current = goToSanta;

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
      // 카메라는 연출 탭 완료(revealCompleted) 시 아래 useEffect에서 이동
      // 연출 없는 경우(myWishReplied=false)도 카메라 이동 없이 대기 → advanceToFinish 후 init effect가 위치 보정
    } else if (phase === "sending_reply") {
      nudgeRef.current.active = false;
      orb.enabled = false;
    } else if (phase === "dismissing") {
      devLog(`[내려놓기] 카메라 이동 시작 (${dismissCamSecRef.current}s)`);
      goToSanta(dismissCamSecRef.current);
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

  // 연출 탭 완료 → 카메라 산타로 이동
  const revealCompletedForCam = useGameStore((s) => s.revealCompleted);
  useEffect(() => {
    if (!revealCompletedForCam || !controls) return;
    devLog("[연출 완료 1/4] 카메라 산타로 이동");
    goToSantaRef.current();
  // goToSantaRef는 ref이므로 deps 불필요; controls 변경 시 재실행
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealCompletedForCam, controls]);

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
        orb.enabled = true;
        if (tr.dest === "floor") {
          applyFloorLimits(orb);
          // 카메라 도착 콜백 (답장 도착 챠킹 등) — 한 번만 발화
          if (onFloorArrived.current) {
            onFloorArrived.current();
            onFloorArrived.current = null;
          }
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
    if (next) {
      stopBgMusic(600);
    } else {
      resumeBgMusic();
    }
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
          onPointerDown={() => playTick()}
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
          onPointerDown={() => playTick()}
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

// ── 재방문: 남은 답장 수 카운터 ───────────────────────────────────────────────
function UnreadReplyCounter() {
  const phase        = useGameStore((s) => s.phase);
  const myWishes     = useGameStore((s) => s.myWishes);
  const readReplyIds = useGameStore((s) => s.readReplyIds);
  const readingMyWish = useGameStore((s) => s.readingMyWish);

  if (phase !== "revisit" || readingMyWish) return null;

  const unreadCount = myWishes.reduce(
    (acc, w) => acc + w.replies.filter((r) => !readReplyIds.includes(r.id)).length,
    0,
  );
  if (unreadCount === 0) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 16,
        left: "50%",
        transform: "translateX(-50%)",
        background: "rgba(192,57,43,0.90)",
        color: "#fff",
        padding: "5px 16px",
        borderRadius: 20,
        fontSize: 13,
        fontFamily: "var(--font-geist-sans), sans-serif",
        fontWeight: 600,
        zIndex: 450,
        pointerEvents: "none",
        whiteSpace: "nowrap",
        boxShadow: "0 1px 8px rgba(0,0,0,0.15)",
      }}
    >
      남은 답장 {unreadCount}통
    </div>
  );
}

// ── 폰트 메트릭스 leva 컨트롤러 (dev 전용) ──────────────────────────────────
function FontMetricsController() {
  const { ascentOverride, descentOverride, lineGapOverride } = useControls("폰트 메트릭스", {
    ascentOverride:   { value: 95,  min: 50,  max: 150, step: 1, label: "ascent-override (%)" },
    descentOverride:  { value: 25,  min: 0,   max: 80,  step: 1, label: "descent-override (%)" },
    lineGapOverride:  { value: 0,   min: 0,   max: 50,  step: 1, label: "line-gap-override (%)" },
  });

  useEffect(() => {
    const id = "gaegu-metrics-override";
    let el = document.getElementById(id) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement("style");
      el.id = id;
      document.head.appendChild(el);
    }
    el.textContent = `
      @font-face {
        font-family: "GaeguLetter";
        src: url("/fonts/Gaegu-Regular.woff2") format("woff2"),
             url("/fonts/Gaegu-Regular.ttf")   format("truetype");
        font-weight: 400 700;
        font-style: normal;
        font-display: block;
        ascent-override:   ${ascentOverride}%;
        descent-override:  ${descentOverride}%;
        line-gap-override: ${lineGapOverride}%;
      }
    `;
  }, [ascentOverride, descentOverride, lineGapOverride]);

  return null;
}

// ── 재방문 답장 도착 인터스티셜 ───────────────────────────────────────────────
function RevisitReplyInterstitial({ onConfirm }: { onConfirm: () => void }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 80);
    return () => clearTimeout(t);
  }, []);
  return (
    <div
      onClick={onConfirm}
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 450,
        cursor: "pointer",
        touchAction: "manipulation",
        opacity: visible ? 1 : 0,
        transition: "opacity 0.5s ease",
      }}
    >
      <div
        style={{
          textAlign: "center",
          padding: "18px 48px",
          borderRadius: 10,
          background: "rgba(255,255,255,0.5)",
        }}
      >
        <p style={{
          fontSize: 20,
          color: "#3d2b1f",
          margin: "0 0 8px",
          lineHeight: 1.4,
          whiteSpace: "nowrap",
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
        }}>
          답장이 도착했어요
        </p>
        <p style={{
          fontSize: 12,
          color: "rgba(0,0,0,0.45)",
          margin: 0,
          fontFamily: "var(--font-geist-sans), sans-serif",
        }}>
          탭해서 확인하기
        </p>
      </div>
    </div>
  );
}

// ── 셰이더 사전 컴파일 (첫 floor 전환 시 셰이더 컴파일 렉 방지) ──────────────
function ScenePrecompiler() {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    // 2초 후 (유저가 intro 편지 읽는 동안) requestIdleCallback으로 컴파일
    // iOS/구 안드로이드는 requestIdleCallback 미지원 → setTimeout fallback
    const run = () => {
      try {
        const t0 = performance.now();
        gl.compile(scene, camera);
        devLog(`[셰이더 컴파일] ${(performance.now() - t0).toFixed(1)}ms`);
      } catch (e) {
        devLog('[셰이더 컴파일] 오류:', e);
      }
    };

    if (typeof requestIdleCallback !== 'undefined') {
      const id = requestIdleCallback(run, { timeout: 4000 });
      return () => cancelIdleCallback(id);
    }
    const timer = setTimeout(run, 2000);
    return () => clearTimeout(timer);
  // gl/scene/camera는 마운트 후 불변 — 의도적으로 deps 생략
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

// ── 환경광 (로컬 HDR — 외부 요청 없음) ──────────────────────────────────────
function EnvLighting() {
  const { envIntensity, envRotY, rightLightInt } = useControls("조명", {
    envIntensity:  { value: 1.00, min: 0, max: 3,             step: 0.05, label: "환경광 강도" },
    envRotY:       { value: 0.1,  min: -Math.PI, max: Math.PI, step: 0.05, label: "환경 회전 Y (하이라이트 위치)" },
    rightLightInt: { value: 0,    min: 0, max: 3,             step: 0.05, label: "보조광 강도 (오른쪽)" },
  });
  const files = "/env/studio_256.hdr";
  const rotation = useMemo(() => new THREE.Euler(0, envRotY, 0), [envRotY]);
  return (
    <>
      <Environment files={files} environmentIntensity={envIntensity} environmentRotation={rotation} />
      <directionalLight intensity={rightLightInt} position={[3, 2, 1]} />
    </>
  );
}

// ── 메인 페이지 ──────────────────────────────────────────────────────────────
export function HomeClient({ shareFrom }: HomeClientProps) {
  const [expression, setExpression]           = useState<Expression>("idle");
  const [paintMode, setPaintMode]             = useState(false);
  const [devMode, setDevMode]                 = useState(false);

  // 입장 모드: checking=API 대기, normal=첫방문/재방문(답장 없음), reply=재방문(답장 있음)
  // → 초기값을 토큰 유무로 결정해서 첫 방문 시 checking 단계를 건너뜀
  const [entryMode, setEntryMode] = useState<"checking" | "normal" | "reply">(() => {
    if (typeof window === "undefined") return "checking";
    return getMyWishTokens().length === 0 ? "normal" : "checking";
  });
  const [replyData, setReplyData] = useState<{ wishes: MyWishData[]; readIds: number[] } | null>(null);

  const cameraCmd        = useRef<"floor" | "santa" | null>(null);
  const onFloorArrivedRef = useRef<(() => void) | null>(null);

  // ── 전역 첫 인터랙션: 오디오 잠금 해제 + BGM 시작 ────────────────────────
  useEffect(() => {
    const handleFirst = () => {
      unlockAudio();
      startBgMusic(2000);
      window.removeEventListener("pointerdown", handleFirst, true);
      window.removeEventListener("keydown",     handleFirst, true);
    };
    window.addEventListener("pointerdown", handleFirst, true);
    window.addEventListener("keydown",     handleFirst, true);
    return () => {
      window.removeEventListener("pointerdown", handleFirst, true);
      window.removeEventListener("keydown",     handleFirst, true);
    };
  }, []);

  useControls("개발", {
    "처음부터 다시": button(() => useGameStore.getState().reset()),
    "바닥 보기":     button(() => { cameraCmd.current = "floor"; useGameStore.setState({ phase: "floor" }); }),
    "산타 보기":     button(() => { cameraCmd.current = "santa"; }),
    "내 소원 기록 지우기": button(() => {
      clearMyWishes();
      useGameStore.getState().reset();
    }),
    "답장 3개 테스트": button(() => {
      const now = new Date().toISOString();
      const fakeWishes: MyWishData[] = [
        { id: 9001, text: "살 빠지게 해주세요", reply_count: 1, curl: 0.3, thickness: 0.5, replies: [
          { id: 90011, text: "당신의 의지를 믿어요! 화이팅!", created_at: now, from_wish_id: 101 },
        ]},
        { id: 9002, text: "좋은 직장 구하게 해주세요", reply_count: 1, curl: 0.6, thickness: 0.7, replies: [
          { id: 90021, text: "분명 좋은 기회가 올 거예요. 응원합니다!", created_at: now, from_wish_id: 202 },
        ]},
        { id: 9003, text: "우리 가족 모두 건강하게 해주세요", reply_count: 1, curl: 0.8, thickness: 0.4, replies: [
          { id: 90031, text: "가족을 사랑하는 마음이 느껴져요. 꼭 건강하길!", created_at: now, from_wish_id: 303 },
        ]},
      ];
      useGameStore.getState().enterRevisit(fakeWishes, []);
    }),
  });

  const { pullMaxIntensity, urgentThresholdSec: urgentThresholdSecLeva } = useControls("산타 반응", {
    pullMaxIntensity:   { value: 1.2, min: 0.5, max: 2.0, step: 0.05, label: "최대 강도 배율" },
    urgentThresholdSec: { value: 5,   min: 1,   max: 30,  step: 0.5,  label: "긴급 메시지 기준 (초)" },
  });
  // PullCoachOverlay는 사용자용 컴포넌트이므로 Leva 의존 대신 fallback 보장
  const urgentThresholdSec = urgentThresholdSecLeva ?? 5;
  const pullMaxIntensityRef = useRef(pullMaxIntensity);
  useEffect(() => {
    pullMaxIntensityRef.current = pullMaxIntensity;
    overlayStore.update({ pullMaxIntensity });
  }, [pullMaxIntensity]);

  const phase        = useGameStore((s) => s.phase);
  const mountKey     = useGameStore((s) => s.mountKey);
  const enterRevisit = useGameStore((s) => s.enterRevisit);

  // ── 안드로이드 꾹 누르기 메뉴 전역 차단 (input/textarea 제외) ──────────
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA") return;
      e.preventDefault();
    };
    document.addEventListener("contextmenu", handler);
    return () => document.removeEventListener("contextmenu", handler);
  }, []);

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

    retryFetch("/api/my-wishes", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...devHeaders() },
      body: JSON.stringify({ tokens }),
    })
      .then((r) => {
        if (!r.ok) {
          devLog(`[네트워크] /api/my-wishes / HTTP ${r.status}`);
          return Promise.reject(new Error(`HTTP ${r.status}`));
        }
        return r.json();
      })
      .then((data: { wishes: MyWishData[] }) => {
        if (data.wishes && data.wishes.length > 0) {
          const readIds = Array.from(getReadReplyIds());
          const readSet = new Set(readIds);
          const hasUnreadReplies = data.wishes.some((w) =>
            w.replies.some((r) => !readSet.has(r.id))
          );
          if (hasUnreadReplies) {
            setReplyData({ wishes: data.wishes, readIds });
            setEntryMode("reply");
          } else {
            setEntryMode("normal");
          }
        } else {
          setEntryMode("normal");
        }
      })
      .catch(() => { setEntryMode("normal"); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "소원 또 빌기" — 새 소원 사이클이 시작되면(mountKey 증가) normal 모드로 복귀
  const prevMountKeyRef = useRef(mountKey);
  useEffect(() => {
    if (mountKey === prevMountKeyRef.current) return;
    prevMountKeyRef.current = mountKey;
    setEntryMode("normal");
  }, [mountKey]);

  // ── sending_reply → 1.15초 뒤 replied (편지 날아가는 동안 카메라 바닥 유지)
  useEffect(() => {
    if (phase !== "sending_reply") return;
    const t = setTimeout(() => useGameStore.getState().sendReply(), 1150);
    return () => clearTimeout(t);
  }, [phase]);

  const dingDelayRef = useRef(0.3);

  // "replied": 연출 없는 경우(myWishReplied=false)만 기존 흐름 처리
  //   연출 있는 경우(myWishReplied=true): 아래 revealCompleted useEffect에서 처리
  useEffect(() => {
    if (phase !== "replied") return;
    if (useGameStore.getState().myWishReplied) {
      devLog("[replied] 연출 대기 — revealCompleted 구독에서 카메라·표정·마무리 처리");
      return;
    }
    devLog("[replied] 연출 없음 — 기존 흐름 (카메라 이동은 finish init effect에서)");
    setExpression("happy");
    const t0 = setTimeout(() => playHappyDing(), 1500 + dingDelayRef.current * 1000);
    const t1 = setTimeout(() => setExpression("idle"), 2500);
    const t2 = setTimeout(() => {
      const { myWishReplied: replied, revealCompleted: revealed } = useGameStore.getState();
      if (!replied && !revealed) {
        devLog("[연출 종료] 원인: replied 타이머 (연출 없음 fallback)");
        useGameStore.getState().advanceToFinish();
      }
    }, 3200);
    return () => { clearTimeout(t0); clearTimeout(t1); clearTimeout(t2); };
  }, [phase]);

  // 연출 탭 완료 → 카메라 산타로 이동 + 표정 + 띵 + 마무리
  const revealCompleted = useGameStore((s) => s.revealCompleted);
  useEffect(() => {
    if (!revealCompleted) return;
    devLog("[연출 완료 2/4] 표정 happy");
    setExpression("happy");
    const t0 = setTimeout(() => { devLog("[연출 완료 3/4] 띵"); playHappyDing(); }, 1500 + dingDelayRef.current * 1000);
    const t1 = setTimeout(() => setExpression("idle"), 2500);
    const t2 = setTimeout(() => { devLog("[연출 종료] 원인: 탭 (revealCompleted 3.2s 후)"); useGameStore.getState().advanceToFinish(); }, 3200);
    return () => { clearTimeout(t0); clearTimeout(t1); clearTimeout(t2); };
  }, [revealCompleted]);

  // 내려놓기 시퀀스 (dismissing phase 전용):
  //   즉시 sad → 카메라 도착 시 띵 → holdTime 유지 → completeDismiss → FinishOverlay
  // (dismissCamSecRef / dismissHoldSecRef는 leva 값 로드 후 아래에서 선언)
  useEffect(() => {
    if (phase !== "dismissing") return;
    const camMs  = dismissCamSecRef.current * 1000;
    const holdMs = dismissHoldSecRef.current * 1000;
    devLog(`[내려놓기] 시작 — sad 표정, 카메라 이동 ${camMs}ms`);
    setExpression("sad");
    const t1 = setTimeout(() => {
      devLog("[내려놓기] 카메라 도착 / 띵");
      playDismissSad();
    }, camMs);
    const t2 = setTimeout(() => {
      devLog("[내려놓기] 결과 창 등장");
      setExpression("idle");
      useGameStore.getState().completeDismiss();
    }, camMs + holdMs);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [phase]);

  useEffect(() => {
    return overlayStore.subscribe(() => {
      const p = useGameStore.getState().phase;
      // "replied" / "dismissing" 중에는 표정 보호
      if (p === "replied") return;
      if (p === "dismissing") {
        devLog("[내려놓기 방해] overlayStore 표정 리셋 차단");
        return;
      }
      const { pullState, pullTension } = overlayStore.get();
      if (pullState !== "grabbing" || pullTension <= 0) { setExpression("idle"); return; }
      setExpression("pull1");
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

  const {
    receiptVolume, receiptCount, receiptFreqMin, receiptFreqMax,
    receiptDuration, receiptWindVol, receiptReverbWet,
    dingVolume, dingPitch, dingDelay,
    errorVolume, errorFreq1, errorFreq2,
    thudVolume, thudFreq,
    tickVolume, tickFreq,
    dismissCamSec, dismissHoldSec, dismissSadVolume, dismissSadPitch,
    cashierVolume, cashierPitch,
  } = useControls("효과음", {
    "샤라라": folder({
      receiptVolume:    { value: 0.30,  min: 0,    max: 1.0,   step: 0.01,  label: "볼륨"      },
      receiptCount:     { value: 40,    min: 5,    max: 80,    step: 1,     label: "반짝이 개수" },
      receiptFreqMin:   { value: 5000,  min: 1000, max: 8000,  step: 100,   label: "음역 최저 Hz" },
      receiptFreqMax:   { value: 9200,  min: 2000, max: 15000, step: 100,   label: "음역 최고 Hz" },
      receiptDuration:  { value: 1.6,   min: 0.01, max: 3.0,   step: 0.01,  label: "지속 시간 (초)" },
      receiptWindVol:   { value: 0.01,  min: 0,    max: 1.0,   step: 0.005, label: "바람 소리 크기" },
      receiptReverbWet: { value: 0.30,  min: 0,    max: 1.0,   step: 0.02,  label: "잔향 길이"  },
    }),
    dingVolume: { value: 0.18, min: 0,   max: 1.0, step: 0.01,  label: "띵 볼륨"       },
    dingPitch:  { value: 1.65, min: 0.5, max: 2.0, step: 0.05,  label: "띵 음 높이"    },
    dingDelay:  { value: 0.3,  min: 0,   max: 2.0, step: 0.05,  label: "띵 지연 시간 (초)" },
    "뿌뿌": folder({
      errorVolume: { value: 0.21, min: 0,   max: 1.0, step: 0.01, label: "볼륨"     },
      errorFreq1:  { value: 250,  min: 100, max: 800, step: 10,   label: "첫째 음 Hz" },
      errorFreq2:  { value: 250,  min: 100, max: 800, step: 10,   label: "둘째 음 Hz" },
    }),
    "툭": folder({
      thudVolume: { value: 0.46, min: 0,   max: 1.0,  step: 0.01, label: "볼륨"    },
      thudFreq:   { value: 150,  min: 50,  max: 400,  step: 5,    label: "음 높이 Hz" },
    }),
    "띡": folder({
      tickVolume: { value: 0.23, min: 0,    max: 0.5,  step: 0.005, label: "볼륨"    },
      tickFreq:   { value: 1700, min: 800,  max: 4000, step: 50,    label: "음 높이 Hz" },
    }),
    "내려놓기": folder({
      dismissCamSec:    { value: 1.6, min: 0.5, max: 4.0, step: 0.1,  label: "카메라 이동 시간 (초)" },
      dismissHoldSec:   { value: 1.8, min: 0.5, max: 5.0, step: 0.1,  label: "서운함 표정 유지 (초)" },
      dismissSadVolume: { value: 0.18, min: 0,   max: 1.0, step: 0.01, label: "효과음 볼륨"           },
      dismissSadPitch:  { value: 1.1,  min: 0.3, max: 2.0, step: 0.05, label: "효과음 음높이"          },
    }),
    "챠킹": folder({
      cashierVolume:  { value: 0.25, min: 0,   max: 1.0, step: 0.01, label: "볼륨"       },
      cashierPitch:   { value: 1.0,  min: 0.5, max: 2.0, step: 0.05, label: "음높이 배율" },
    }),
  });
  const { bgEnabled, bgVolume, bgTempo } = useControls("배경음악", {
    bgEnabled: { value: true,  label: "켜기/끄기" },
    bgVolume:  { value: 0.08,  min: 0,   max: 0.5, step: 0.005, label: "볼륨" },
    bgTempo:   { value: 1.0,   min: 0.5, max: 2.0, step: 0.05,  label: "템포 배율" },
  });
  useEffect(() => {
    setBgMusicEnabled(bgEnabled);
  }, [bgEnabled]);
  useEffect(() => {
    setBgMusicVolume(bgVolume);
  }, [bgVolume]);
  useEffect(() => {
    setBgTempoMultiplier(bgTempo);
  }, [bgTempo]);

  useEffect(() => {
    sfxParams.receiptVolume    = receiptVolume;
    sfxParams.receiptCount     = receiptCount;
    sfxParams.receiptFreqMin   = receiptFreqMin;
    sfxParams.receiptFreqMax   = receiptFreqMax;
    sfxParams.receiptDuration  = receiptDuration;
    sfxParams.receiptWindVol   = receiptWindVol;
    sfxParams.receiptReverbWet = receiptReverbWet;
    sfxParams.dingVolume       = dingVolume;
    sfxParams.dingPitch        = dingPitch;
    dingDelayRef.current       = dingDelay;
    sfxParams.errorVolume      = errorVolume;
    sfxParams.errorFreq1       = errorFreq1;
    sfxParams.errorFreq2       = errorFreq2;
    sfxParams.thudVolume          = thudVolume;
    sfxParams.thudFreq            = thudFreq;
    sfxParams.tickVolume          = tickVolume;
    sfxParams.tickFreq            = tickFreq;
    sfxParams.dismissSadVolume    = dismissSadVolume ?? 0.18;
    sfxParams.dismissSadPitch     = dismissSadPitch  ?? 1.1;
    sfxParams.cashierVolume       = cashierVolume    ?? 0.25;
    sfxParams.cashierPitch        = cashierPitch     ?? 1.0;
  }, [receiptVolume, receiptCount, receiptFreqMin, receiptFreqMax,
      receiptDuration, receiptWindVol, receiptReverbWet,
      dingVolume, dingPitch, dingDelay,
      errorVolume, errorFreq1, errorFreq2,
      thudVolume, thudFreq,
      tickVolume, tickFreq,
      dismissSadVolume, dismissSadPitch,
      cashierVolume, cashierPitch]);

  const dismissCamSecRef  = useRef(dismissCamSec  ?? 1.6);
  useEffect(() => { dismissCamSecRef.current  = dismissCamSec  ?? 1.6; }, [dismissCamSec]);
  const dismissHoldSecRef = useRef(dismissHoldSec ?? 1.8);
  useEffect(() => { dismissHoldSecRef.current = dismissHoldSec ?? 1.8; }, [dismissHoldSec]);

  // ── 답장 연출 Leva 컨트롤 ──────────────────────────────────────────────────
  const { revealDyeMs, revealHoldMs } = useControls("답장 연출", {
    "미리보기": button(() => { useGameStore.getState().setPreviewReveal(true); }),
    revealDyeMs:  { value: 1000, min: 300,  max: 3000, step: 100, label: "물드는 시간 (ms)" },
    revealHoldMs: { value: 2000, min: 500,  max: 5000, step: 250, label: "텍스트 유지 시간 (ms)" },
  });
  useEffect(() => {
    revealParams.dyeMs  = revealDyeMs;
    revealParams.holdMs = revealHoldMs;
  }, [revealDyeMs, revealHoldMs]);

  // ── Great Vibes 폰트 사전 로드 (바닥 화면 진입 시, 초기 로딩 속도 영향 없게) ──
  useEffect(() => {
    if (phase !== "floor" && phase !== "revisit") return;
    if (typeof document === "undefined") return;
    if (document.getElementById("great-vibes-font")) return;
    const link = document.createElement("link");
    link.id   = "great-vibes-font";
    link.rel  = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Great+Vibes&display=swap";
    document.head.appendChild(link);
  }, [phase]);

  const fontReady = useFontReady();

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#fffbea", touchAction: "none", overflow: "hidden" }}>
      <Leva hidden={!devMode} />
      {devMode && <FontMetricsController />}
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
      {entryMode === "reply" && replyData && fontReady && (
        <RevisitReplyInterstitial
          onConfirm={() => {
            onFloorArrivedRef.current = () => playCashierChime();
            const { wishes, readIds } = replyData;
            setReplyData(null);       // 인터스티셜 숨기기
            enterRevisit(wishes, readIds); // entryMode는 "reply"로 유지 → 편지 절대 안 뜸
          }}
        />
      )}
      {entryMode === "normal" && <LetterOverlayMounted />}
      <WishReadOverlayMounted />
      <NetworkErrorOverlay />
      <NoMatchOverlay />
      {phase === "finish" && <FinishOverlay />}
      <RevisitNoReplyCard />
      <UnreadReplyCounter />
      <ReplyLetterOverlay />
      <WishCrisisOverlay />
      <PullCoachOverlay urgentThresholdSec={urgentThresholdSec} />
      <FloorHintOverlay />
      <ReplyRevealOverlay />
      <StrandInfoCard />
      <Canvas camera={{ position: [0, 0.5, 5] }}>
        <EnvLighting />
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
          cameraCmd={cameraCmd}
          dismissCamSecRef={dismissCamSecRef}
          onFloorArrived={onFloorArrivedRef}
        />
        <HudStrand />
        <ReplyRevealHud />
        <ScenePrecompiler />
      </Canvas>
    </div>
  );
}
