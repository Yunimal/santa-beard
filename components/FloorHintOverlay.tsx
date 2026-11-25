"use client";
import { useEffect, useRef, useState } from "react";
import { useControls } from "leva";
import { useGameStore } from "@/stores/gameStore";
import { getMurmurScreenPos } from "@/lib/murmurOverlayStore";
import { requestGlowFlash } from "@/lib/floorHintSignal";

// HomeClient 카메라 전환 시간과 맞춤
const CAMERA_ARRIVE_MS = 1600;

export function FloorHintOverlay() {
  const phase            = useGameStore(s => s.phase);
  const noMatchAvailable = useGameStore(s => s.noMatchAvailable);
  const selectedWish     = useGameStore(s => s.selectedWish);

  const { hintOffsetY, hintDurationSec } = useControls("바닥 안내", {
    hintOffsetY:     { value: 60, min: 0,  max: 200, step: 5,   label: "수염 위 높이 (px)" },
    hintDurationSec: { value: 5,  min: 1,  max: 15,  step: 0.5, label: "안내 표시 시간 (초)" },
  });
  const hintOffsetYRef     = useRef(hintOffsetY);
  const hintDurationSecRef = useRef(hintDurationSec);
  useEffect(() => { hintOffsetYRef.current     = hintOffsetY;     }, [hintOffsetY]);
  useEffect(() => { hintDurationSecRef.current = hintDurationSec; }, [hintDurationSec]);

  const [oraOpacity, setOraOpacity]           = useState(0);
  const [strandHintVisible, setStrandHintVisible] = useState(false);

  const cameraArrivedRef     = useRef(false);
  const strandHintShownRef   = useRef(false);
  const selectedWishRef      = useRef(selectedWish);
  useEffect(() => { selectedWishRef.current = selectedWish; }, [selectedWish]);

  // 빛나는 수염 근처 텍스트 DOM 직접 조작 (60fps 업데이트를 state 없이)
  const hintDivRef = useRef<HTMLDivElement>(null);

  const isFloor = phase === "floor";

  // ── floor 종료 시 초기화 ───────────────────────────────────────────────────
  useEffect(() => {
    if (isFloor) return;
    setOraOpacity(0);
    setStrandHintVisible(false);
    strandHintShownRef.current = false;
    cameraArrivedRef.current   = false;
  }, [isFloor]);

  // ── noMatchAvailable 되면 즉시 숨기기 ───────────────────────────────────────
  useEffect(() => {
    if (noMatchAvailable) setOraOpacity(0);
  }, [noMatchAvailable]);

  // ── "어라?" 등장 + 카메라 도착 타이머 ────────────────────────────────────────
  useEffect(() => {
    if (!isFloor || noMatchAvailable) return;

    const t1 = setTimeout(() => setOraOpacity(1),    80);
    const t2 = setTimeout(() => setOraOpacity(0),  1250);
    const t3 = setTimeout(() => {
      cameraArrivedRef.current = true;
      if (selectedWishRef.current && !strandHintShownRef.current) {
        setStrandHintVisible(true);
        strandHintShownRef.current = true;
      }
    }, CAMERA_ARRIVE_MS);

    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  // selectedWish는 ref로 접근하므로 deps 에서 제외
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFloor, noMatchAvailable]);

  // ── selectedWish가 카메라 도착 후에 늦게 오는 경우 ──────────────────────────
  useEffect(() => {
    if (!selectedWish || !cameraArrivedRef.current || strandHintShownRef.current || noMatchAvailable) return;
    setStrandHintVisible(true);
    strandHintShownRef.current = true;
  }, [selectedWish, noMatchAvailable]);

  // ── 5초 타이머: 반짝임 + 힌트 통통 ─────────────────────────────────────────
  useEffect(() => {
    if (!strandHintVisible) return;
    const t = setTimeout(() => {
      requestGlowFlash();
      const el = hintDivRef.current;
      if (el) {
        el.style.animation = "none";
        el.getBoundingClientRect(); // force reflow
        el.style.animation = "floorHintBounce 0.55s ease-out";
      }
    }, hintDurationSecRef.current * 1000);
    return () => clearTimeout(t);
  }, [strandHintVisible]);

  // ── 빛나는 수염 화면 좌표 폴링 → 텍스트 위치 직접 갱신 ──────────────────────
  useEffect(() => {
    if (!strandHintVisible) return;
    let rafId: number;
    const tick = () => {
      const pos = getMurmurScreenPos();
      const el  = hintDivRef.current;
      if (el) {
        if (pos) {
          el.style.left    = `${pos.x}px`;
          el.style.top     = `${pos.y - hintOffsetYRef.current}px`;
          el.style.opacity = "1";
        } else {
          el.style.opacity = "0";
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [strandHintVisible]);

  // ── 렌더 ─────────────────────────────────────────────────────────────────
  if (!isFloor || noMatchAvailable) return null;

  return (
    <>
      {/* "어라?" — 카메라 이동 중 화면 중앙 */}
      <div
        style={{
          position:   "fixed",
          top:        "50%",
          left:       "50%",
          transform:  "translate(-50%, -50%)",
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
          fontSize:   30,
          color:      "#5a3e2b",
          pointerEvents: "none",
          zIndex:     200,
          opacity:    oraOpacity,
          transition: "opacity 0.35s ease",
          textShadow: "0 0 14px rgba(255,251,234,0.98), 0 0 30px rgba(255,245,210,0.65)",
          userSelect: "none",
          WebkitUserSelect: "none",
        } as React.CSSProperties}
      >
        어라?
      </div>

      {/* 수염 근처 안내 — 카메라 도착 후 */}
      {strandHintVisible && (
        <div
          ref={hintDivRef}
          style={{
            position:   "fixed",
            left:       0,
            top:        0,
            transform:  "translateX(-50%)",
            fontFamily: "var(--font-letter), 'Gaegu', cursive",
            fontSize:   15,
            color:      "#5a3e2b",
            pointerEvents: "none",
            zIndex:     200,
            whiteSpace: "nowrap",
            textShadow: "0 0 10px rgba(255,251,234,0.98), 0 0 22px rgba(255,245,210,0.75)",
            animation:  "floorHintFadeIn 0.5s ease-out forwards",
            opacity:    0,
            userSelect: "none",
            WebkitUserSelect: "none",
          } as React.CSSProperties}
        >
          저기 빛나는 수염이 있네요. 눌러볼까요?
        </div>
      )}
    </>
  );
}
