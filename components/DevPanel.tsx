"use client";
import { Expression } from "./Santa";

const BUTTONS: { label: string; value: Expression }[] = [
  { label: "기본",   value: "idle"  },
  { label: "당기기", value: "pull1" },
  { label: "웃음",  value: "happy" },
  { label: "서운함", value: "sad"   },
];

export function DevPanel({
  expression,
  onSelect,
}: {
  expression: Expression;
  onSelect: (e: Expression) => void;
}) {
  return (
    <div
      style={{
        position: "fixed",
        top: 16,
        left: 16,
        display: "flex",
        flexDirection: "column",
        gap: 6,
        zIndex: 100,
      }}
    >
      {BUTTONS.map(({ label, value }) => (
        <button
          key={value}
          onClick={() => onSelect(value)}
          style={{
            padding: "6px 14px",
            border: "1px solid #ccc",
            borderRadius: 6,
            background: expression === value ? "#333" : "#fff",
            color: expression === value ? "#fff" : "#333",
            cursor: "pointer",
            fontSize: 13,
            fontFamily: "sans-serif",
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
