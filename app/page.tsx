"use client";
import { Suspense, useState, useEffect, useRef } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { OrbitControls, Environment, ContactShadows } from "@react-three/drei";
import { useControls, button } from "leva";
import { Santa, Expression } from "@/components/Santa";
import { DevPanel } from "@/components/DevPanel";
import { GrabDebugOverlay } from "@/components/GrabDebugOverlay";
import { LetterOverlay } from "@/components/LetterOverlay";
import { PullNotification } from "@/components/PullNotification";
import { StrandInfoCard } from "@/components/StrandInfoCard";
import { overlayStore } from "@/stores/overlayStore";
import { useGameStore } from "@/stores/gameStore";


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
      const { fps, strandCount, showStats } = overlayStore.get();
      el.style.display = showStats ? "block" : "none";
      el.textContent = `${fps} FPS | ${strandCount} strands`;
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
    }} />
  );
}

// ── 리셋 시 LetterOverlay 를 완전히 리마운트 ─────────────────────────────────
function LetterOverlayMounted() {
  const mountKey = useGameStore((s) => s.mountKey);
  return <LetterOverlay key={mountKey} />;
}

// ── 소원 제출 후 "수염 뽑아주세요" 힌트 ─────────────────────────────────────
function PullHint() {
  const phase = useGameStore((s) => s.phase);
  type HintState = "hidden" | "visible" | "fading";
  const [state, setState] = useState<HintState>("hidden");

  useEffect(() => {
    if (phase !== "sent") return;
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
        top: 28,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 500,
        pointerEvents: "none",
        transition: "opacity 0.4s",
        opacity: state === "visible" ? 1 : 0,
        whiteSpace: "nowrap",
      }}
    >
      <div
        style={{
          background: "rgba(255,255,255,0.88)",
          padding: "10px 22px",
          borderRadius: 20,
          fontSize: 14,
          fontFamily: "inherit",
          color: "#555",
          boxShadow: "0 2px 14px rgba(0,0,0,0.1)",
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
}: {
  santaY: number;
  cameraYOffset: number;
  cameraZ: number;
  targetYOffset: number;
  cameraTilt: number;
  paintMode: boolean;
}) {
  const { camera, controls, size } = useThree();

  useEffect(() => {
    if (!controls) return;

    const aspect = size.width / size.height;
    // 세로 화면(폰)에서 카메라를 비율에 맞게 뒤로 물림
    const responsiveZ = aspect >= 1 ? cameraZ : cameraZ / aspect;

    const tiltRad = (cameraTilt * Math.PI) / 180;
    const targetY = santaY + targetYOffset;
    const camY   = targetY + cameraYOffset + responsiveZ * Math.sin(tiltRad);
    const camZ   = responsiveZ * Math.cos(tiltRad);

    camera.position.set(0, camY, camZ);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const orbits = controls as any;
    orbits.target.set(0, targetY, 0);
    orbits.update(); // zero delta → position unchanged, lookAt 갱신
  }, [santaY, cameraYOffset, cameraZ, targetYOffset, cameraTilt, camera, controls, size]);

  return <OrbitControls makeDefault enabled={!paintMode} />;
}

// ── 메인 페이지 ──────────────────────────────────────────────────────────────
export default function Home() {
  const [expression, setExpression] = useState<Expression>("idle");
  const [paintMode, setPaintMode]   = useState(false);

  useControls("개발", {
    "처음부터 다시": button(() => useGameStore.getState().reset()),
  });

  const { pull2Threshold } = useControls("산타 반응", {
    pull2Threshold: { value: 0.6, min: 0, max: 1, step: 0.01, label: "pull2 기준값" },
  });
  const pull2ThresholdRef = useRef(pull2Threshold);
  useEffect(() => { pull2ThresholdRef.current = pull2Threshold; }, [pull2Threshold]);

  useEffect(() => {
    return overlayStore.subscribe(() => {
      const { pullState, pullTension } = overlayStore.get();
      if (pullState !== "grabbing") { setExpression("idle"); return; }
      if (pullTension <= 0) { setExpression("idle"); return; }
      setExpression(pullTension > pull2ThresholdRef.current ? "pull2" : "pull1");
    });
  }, []);

  const { santaY } = useControls("움직임", {
    santaY: { value: 0, min: -3, max: 3, step: 0.05, label: "Y 위치" },
  });

  const { cameraYOffset, cameraZ, targetYOffset, cameraTilt } = useControls("카메라", {
    cameraYOffset: { value: 0, min: -3, max: 3,  step: 0.05, label: "카메라 높이 보정" },
    cameraZ:       { value: 5, min: 1,  max: 15, step: 0.1,  label: "카메라 거리" },
    targetYOffset: { value: 0, min: -3, max: 3,  step: 0.05, label: "바라보는 높이 보정" },
    cameraTilt:    { value: 5, min: 0,  max: 30, step: 1,    label: "내려다보는 각도 (°)" },
  });

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#fffbea", touchAction: "none", overflow: "hidden" }}>
      <DevPanel expression={expression} onSelect={setExpression} />
      <GrabDebugOverlay />
      <PullerHUDDisplay />
      <PerfHUDDisplay />
      <LetterOverlayMounted />
      <PullHint />
      <PullNotification />
      <StrandInfoCard />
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
          <ContactShadows
            position={[0, -2.2, 0]}
            opacity={0.35}
            scale={6}
            blur={2.5}
            far={3}
          />
        </Suspense>
        <CameraController
          santaY={santaY}
          cameraYOffset={cameraYOffset}
          cameraZ={cameraZ}
          targetYOffset={targetYOffset}
          cameraTilt={cameraTilt}
          paintMode={paintMode}
        />
      </Canvas>
    </div>
  );
}
