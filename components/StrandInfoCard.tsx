"use client";
import { useEffect, useState } from "react";
import { useGameStore } from "@/stores/gameStore";


type CardState = "hidden" | "visible" | "fading";

export function StrandInfoCard() {
  const landingKey       = useGameStore((s) => s.landingKey);
  const pullNumber       = useGameStore((s) => s.pullNumber);
  const strandThickness  = useGameStore((s) => s.strandThickness);
  const strandCurl       = useGameStore((s) => s.strandCurl);
  const advanceToFloor   = useGameStore((s) => s.advanceToFloor);
  const [state, setState] = useState<CardState>("hidden");

  useEffect(() => {
    if (landingKey === 0) return;
    setState("visible");
    const t1 = setTimeout(() => setState("fading"), 2600);
    const t2 = setTimeout(() => { setState("hidden"); advanceToFloor(); }, 3000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [landingKey, advanceToFloor]);

  if (state === "hidden") return null;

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
      style={{
        position: "fixed",
        bottom: "14%",
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 600,
        pointerEvents: "none",
        transition: "opacity 0.4s",
        opacity: state === "visible" ? 1 : 0,
        whiteSpace: "nowrap",
      }}
    >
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
    </div>
  );
}
