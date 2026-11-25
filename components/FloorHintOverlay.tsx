"use client";
import { useEffect, useRef, useState } from "react";
import { useControls } from "leva";
import { useGameStore } from "@/stores/gameStore";
import { requestGlowFlash } from "@/lib/floorHintSignal";

const CAMERA_ARRIVE_MS = 1600;

export function FloorHintOverlay() {
  const phase            = useGameStore(s => s.phase);
  const noMatchAvailable = useGameStore(s => s.noMatchAvailable);
  const selectedWish     = useGameStore(s => s.selectedWish);

  const { hintDurationSec } = useControls("바닥 안내", {
    hintDurationSec: { value: 5, min: 1, max: 15, step: 0.5, label: "안내 표시 시간 (초)" },
  });
  const hintDurationSecRef = useRef(hintDurationSec);
  useEffect(() => { hintDurationSecRef.current = hintDurationSec; }, [hintDurationSec]);

  const [oraOpacity,        setOraOpacity]        = useState(0);
  const [strandHintOpacity, setStrandHintOpacity] = useState(0);
  const [strandHintVisible, setStrandHintVisible] = useState(false);

  const cameraArrivedRef   = useRef(false);
  const strandHintShownRef = useRef(false);
  const selectedWishRef    = useRef(selectedWish);
  useEffect(() => { selectedWishRef.current = selectedWish; }, [selectedWish]);

  const hintDivRef = useRef<HTMLDivElement>(null);

  const isFloor = phase === "floor";

  // ── floor 종료 시 초기화 ───────────────────────────────────────────────────
  useEffect(() => {
    if (isFloor) return;
    setOraOpacity(0);
    setStrandHintOpacity(0);
    setStrandHintVisible(false);
    strandHintShownRef.current = false;
    cameraArrivedRef.current   = false;
  }, [isFloor]);

  // ── noMatchAvailable → 즉시 숨기기 ──────────────────────────────────────────
  useEffect(() => {
    if (noMatchAvailable) setOraOpacity(0);
  }, [noMatchAvailable]);

  // ── "어라?" 등장 + 카메라 도착 타이머 ────────────────────────────────────────
  useEffect(() => {
    if (!isFloor || noMatchAvailable) return;

    const t1 = setTimeout(() => setOraOpacity(1),   80);
    const t2 = setTimeout(() => setOraOpacity(0), 1250);
    const t3 = setTimeout(() => {
      cameraArrivedRef.current = true;
      if (selectedWishRef.current && !strandHintShownRef.current) {
        setStrandHintVisible(true);
        strandHintShownRef.current = true;
      }
    }, CAMERA_ARRIVE_MS);

    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFloor, noMatchAvailable]);

  // ── selectedWish가 카메라 도착 후에 늦게 오는 경우 ──────────────────────────
  useEffect(() => {
    if (!selectedWish || !cameraArrivedRef.current || strandHintShownRef.current || noMatchAvailable) return;
    setStrandHintVisible(true);
    strandHintShownRef.current = true;
  }, [selectedWish, noMatchAvailable]);

  // ── strandHintVisible → fade in ───────────────────────────────────────────
  useEffect(() => {
    if (!strandHintVisible) return;
    const t = setTimeout(() => setStrandHintOpacity(1), 50);
    return () => clearTimeout(t);
  }, [strandHintVisible]);

  // ── 5초 타이머: 반짝임 + 힌트 통통 ─────────────────────────────────────────
  useEffect(() => {
    if (!strandHintVisible) return;
    const t = setTimeout(() => {
      requestGlowFlash();
      const el = hintDivRef.current;
      if (el) {
        el.style.animation = "none";
        el.getBoundingClientRect();
        el.style.animation = "floorHintBounce 0.55s ease-out";
      }
    }, hintDurationSecRef.current * 1000);
    return () => clearTimeout(t);
  }, [strandHintVisible]);

  // ── 렌더 ─────────────────────────────────────────────────────────────────
  if (!isFloor || noMatchAvailable) return null;

  const centerStyle: React.CSSProperties = {
    position:   "fixed",
    top:        "50%",
    left:       "50%",
    transform:  "translate(-50%, -50%)",
    fontFamily: "var(--font-letter), 'Gaegu', cursive",
    fontSize:   30,
    color:      "#5a3e2b",
    pointerEvents: "none",
    zIndex:     200,
    textShadow: "0 0 14px rgba(255,251,234,0.98), 0 0 30px rgba(255,245,210,0.65)",
    userSelect: "none",
    WebkitUserSelect: "none" as React.CSSProperties["WebkitUserSelect"],
    whiteSpace: "nowrap",
  };

  return (
    <>
      {/* "어라?" — 카메라 이동 중 */}
      <div style={{ ...centerStyle, opacity: oraOpacity, transition: "opacity 0.35s ease" }}>
        어라?
      </div>

      {/* 수염 안내 — 카메라 도착 후, 화면 중앙 같은 위치 */}
      {strandHintVisible && (
        <div
          ref={hintDivRef}
          style={{ ...centerStyle, opacity: strandHintOpacity, transition: "opacity 0.35s ease" }}
        >
          저기 빛나는 수염이 있네요? 눌러볼까요?
        </div>
      )}
    </>
  );
}
