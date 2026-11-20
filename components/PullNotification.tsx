"use client";
import { useState, useEffect } from "react";
import { useGameStore } from "@/stores/gameStore";

export function PullNotification() {
  const phase      = useGameStore((s) => s.phase);
  const pullNumber = useGameStore((s) => s.pullNumber);

  type State = "hidden" | "showing" | "fading";
  const [state, setState] = useState<State>("hidden");

  useEffect(() => {
    if (phase !== "pulled") return;
    setState("showing");
    const t1 = setTimeout(() => setState("fading"), 2000);
    const t2 = setTimeout(() => setState("hidden"), 2500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [phase, pullNumber]);

  if (state === "hidden") return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 600,
        pointerEvents: "none",
        transition: "opacity 0.4s, transform 0.4s",
        opacity: state === "showing" ? 1 : 0,
        transform: state === "showing" ? "scale(1)" : "scale(0.95)",
      }}
    >
      <div
        style={{
          background: "rgba(255,255,255,0.95)",
          borderRadius: 24,
          padding: "28px 44px",
          textAlign: "center",
          fontFamily: "inherit",
          boxShadow: "0 8px 48px rgba(192,57,43,0.18)",
        }}
      >
        <div style={{ fontSize: 15, color: "#999", marginBottom: 4 }}>
          당신은 산타의
        </div>
        <div style={{ fontSize: 48, fontWeight: 900, color: "#c0392b", lineHeight: 1.1, letterSpacing: "-1px" }}>
          {pullNumber.toLocaleString()}번째
        </div>
        <div style={{ fontSize: 15, color: "#555", marginTop: 6 }}>
          수염을 뽑았습니다
        </div>
      </div>
    </div>
  );
}
