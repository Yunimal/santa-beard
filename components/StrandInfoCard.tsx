"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { useGameStore } from "@/stores/gameStore";
import { devLog } from "@/lib/devMode";

function CardContent() {
  const pullNumber      = useGameStore((s) => s.pullNumber);
  const strandThickness = useGameStore((s) => s.strandThickness);
  const strandCurl      = useGameStore((s) => s.strandCurl);
  const wishId          = useGameStore((s) => s.wishId);
  const serverThickPct  = useGameStore((s) => s.thickPct);
  const serverCurlPct   = useGameStore((s) => s.curlPct);
  const wishType        = useGameStore((s) => s.wishType);
  const advanceToFloor  = useGameStore((s) => s.advanceToFloor);

  const [opacity, setOpacity] = useState(0);
  const firedRef = useRef(false);

  useEffect(() => {
    devLog("상태: pulled → receipt");
    const t = setTimeout(() => setOpacity(1), 20);
    return () => clearTimeout(t);
  }, []);

  const handleTap = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (firedRef.current) return;
    firedRef.current = true;
    setOpacity(0);
    setTimeout(() => {
      devLog("상태: receipt → floor");
      advanceToFloor();
    }, 350);
  }, [advanceToFloor]);

  // 서버 값이 있으면 사용, 없으면 로컬 랜덤 값으로 대체
  const displayNumber = wishId ?? pullNumber;

  const thickLabel = (() => {
    if (serverThickPct !== null) {
      return serverThickPct <= 50
        ? `굵기 상위 ${serverThickPct}%`
        : `굵기 하위 ${100 - serverThickPct}%`;
    }
    const pct = strandThickness > 0.5
      ? Math.max(1, Math.round((1 - strandThickness) * 100))
      : Math.max(1, Math.round(strandThickness * 100));
    return strandThickness > 0.5 ? `굵기 상위 ${pct}%` : `굵기 하위 ${pct}%`;
  })();

  const curlLabel = (() => {
    if (serverCurlPct !== null) {
      return serverCurlPct <= 50
        ? `곱슬거림 상위 ${serverCurlPct}%`
        : `곱슬거림 하위 ${100 - serverCurlPct}%`;
    }
    const pct = strandCurl > 0.5
      ? Math.max(1, Math.round((1 - strandCurl) * 100))
      : Math.max(1, Math.round(strandCurl * 100));
    return strandCurl > 0.5 ? `곱슬거림 상위 ${pct}%` : `곱슬거림 하위 ${pct}%`;
  })();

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
        paddingBottom: "30%",
        cursor: "pointer",
        WebkitTapHighlightColor: "transparent",
        opacity,
        transition: "opacity 0.35s",
        pointerEvents: opacity === 0 ? "none" : "auto",
      }}
    >
      <div
        style={{
          background: "rgba(250, 245, 235, 0.55)",
          backdropFilter: "blur(12px)",
          WebkitBackdropFilter: "blur(12px)",
          padding: "18px 32px 14px",
          borderRadius: 14,
          textAlign: "center",
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
          maxWidth: "min(88vw, 360px)",
          boxShadow:
            "0 4px 24px rgba(0,0,0,0.11), 0 1px 4px rgba(0,0,0,0.06), inset 0 1px 0 rgba(255,255,255,0.8)",
        }}
      >
        <div style={{ fontSize: 15, color: "#7a6a55", marginBottom: 8, lineHeight: 1.5 }}>
          당신은 산타의{" "}
          <span style={{ color: "#5a3e2b", fontSize: 18, fontWeight: 400, fontFamily: "inherit" }}>
            {displayNumber.toLocaleString()}
          </span>
          번째 수염을 뽑았습니다
        </div>
        {wishType && (
          <div style={{ fontSize: 14, color: "#5a3e2b", marginBottom: 6, fontWeight: 400 }}>
            {wishType}
          </div>
        )}
        <div style={{ fontSize: 13, color: "#a08060", lineHeight: 1.9 }}>
          <div>{thickLabel}</div>
          <div>{curlLabel}</div>
        </div>
        <div
          style={{
            fontSize: 12,
            color: "rgba(90,62,43,0.65)",
            letterSpacing: "0.08em",
            fontFamily: "var(--font-letter), 'Gaegu', cursive",
            marginTop: 12,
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
