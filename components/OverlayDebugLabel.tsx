"use client";
import { isDevMode } from "@/lib/devMode";

export function OverlayDebugLabel({ name, phase }: { name: string; phase: string }) {
  if (!isDevMode()) return null;
  return (
    <div
      style={{
        position: "absolute",
        top: 4,
        left: 4,
        background: "rgba(200,0,0,0.88)",
        color: "white",
        fontSize: 9,
        lineHeight: 1.3,
        padding: "2px 5px",
        borderRadius: 3,
        fontFamily: "monospace",
        zIndex: 9999,
        pointerEvents: "none",
        whiteSpace: "nowrap",
      }}
    >
      {name}
      <br />
      {phase}
    </div>
  );
}
