"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { useGameStore } from "@/stores/gameStore";

function CardContent() {
  const pullNumber      = useGameStore((s) => s.pullNumber);
  const strandThickness = useGameStore((s) => s.strandThickness);
  const strandCurl      = useGameStore((s) => s.strandCurl);
  const advanceToFloor  = useGameStore((s) => s.advanceToFloor);

  const [opacity, setOpacity] = useState(0);
  const firedRef = useRef(false);

  useEffect(() => {
    console.log("상태: pulled → receipt");
    const t = setTimeout(() => setOpacity(1), 20);
    return () => clearTimeout(t);
  }, []);

  const handleTap = useCallback(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    setOpacity(0);
    setTimeout(() => {
      console.log("상태: receipt → floor");
      advanceToFloor();
    }, 350);
  }, [advanceToFloor]);

  const thickPct   = strandThickness > 0.5
    ? Math.max(1, Math.round((1 - strandThickness) * 100))
    : Math.max(1, Math.round(strandThickness * 100));
  const thickLabel = strandThickness > 0.5
    ? `굵기 상위 ${thickPct}%`
    : `굵기 하위 ${thickPct}%`;

  const curlPct   = strandCurl > 0.5
    ? Math.max(1, Math.round((1 - strandCurl) * 100))
    : Math.max(1, Math.round(strandCurl * 100));
  const curlLabel = strandCurl > 0.5
    ? `곱슬거림 상위 ${curlPct}%`
    : `곱슬거림 하위 ${curlPct}%`;

  return (
    <div
      data-testid="strand-receipt"
      onClick={handleTap}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 600,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-end",
        paddingBottom: "12%",
        cursor: "pointer",
        WebkitTapHighlightColor: "transparent",
        opacity,
        transition: "opacity 0.35s",
        pointerEvents: opacity === 0 ? "none" : "auto",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
        <div
          style={{
            background: "#fdf8ef",
            padding: "18px 32px",
            borderRadius: 14,
            textAlign: "center",
            fontFamily: "var(--font-letter), 'Gaegu', cursive",
            boxShadow:
              "0 4px 24px rgba(0,0,0,0.11), 0 1px 4px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.8)",
          }}
        >
          <div style={{ fontSize: 15, color: "#7a6a55", marginBottom: 8, lineHeight: 1.5 }}>
            당신은 산타의{" "}
            <strong style={{ color: "#5a3e2b", fontSize: 18 }}>
              {pullNumber.toLocaleString()}
            </strong>
            번째 수염을 뽑았습니다
          </div>
          <div style={{ fontSize: 13, color: "#a08060", lineHeight: 1.9 }}>
            <div>{thickLabel}</div>
            <div>{curlLabel}</div>
          </div>
        </div>
        <div
          style={{
            fontSize: 12,
            color: "rgba(90,62,43,0.5)",
            letterSpacing: "0.08em",
            fontFamily: "var(--font-letter), 'Gaegu', cursive",
          }}
        >
          탭해서 계속
        </div>
      </div>
    </div>
  );
}

export function StrandInfoCard() {
  const phase = useGameStore((s) => s.phase);
  if (phase !== "receipt") return null;
  return <CardContent />;
}
