"use client";
import { useGameStore } from "@/stores/gameStore";

// 소원 또는 답장에서 crisis 감지 시 보여주는 오버레이
export function CrisisOverlay({ onClose }: { onClose?: () => void }) {
  const defaultClose = useGameStore((s) => s.reset);
  const handleClose = onClose ?? defaultClose;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 800,
        background: "rgba(253,248,239,0.97)",
        padding: "0 24px",
      }}
    >
      <div
        style={{
          maxWidth: 340,
          width: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 20,
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
        }}
      >
        {/* 따뜻한 메시지 */}
        <div
          style={{
            background: "#fff",
            borderRadius: 20,
            padding: "24px 28px",
            textAlign: "center",
            lineHeight: 1.85,
            fontSize: 16,
            color: "#3d2b1f",
            boxShadow: "0 4px 24px rgba(0,0,0,0.08)",
            border: "1px solid rgba(165,140,100,0.15)",
          }}
        >
          많이 힘들었구나.<br />
          이 소원은 산타가 꼭 안고 있을게.<br />
          혼자 견디지 않아도 괜찮아요.
        </div>

        {/* 상담 안내 */}
        <div
          style={{
            background: "#fff8f0",
            borderRadius: 16,
            padding: "18px 24px",
            width: "100%",
            boxSizing: "border-box",
            border: "1px solid rgba(165,140,100,0.15)",
          }}
        >
          <div
            style={{
              fontSize: 12,
              color: "#a08060",
              textAlign: "center",
              marginBottom: 12,
              fontFamily: "var(--font-geist-sans), sans-serif",
              letterSpacing: "0.04em",
            }}
          >
            24시간 무료 상담
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <HotlineItem name="자살예방상담전화" number="109" />
            <HotlineItem name="정신건강위기상담전화" number="1577-0199" />
          </div>
        </div>

        {/* 닫기 */}
        <button
          onClick={handleClose}
          style={{
            padding: "13px 48px",
            borderRadius: 24,
            border: "none",
            background: "#3d2b1f",
            color: "#fff",
            fontSize: 15,
            fontWeight: 600,
            fontFamily: "var(--font-geist-sans), sans-serif",
            cursor: "pointer",
            touchAction: "manipulation",
            boxShadow: "0 3px 12px rgba(61,43,31,0.25)",
          }}
        >
          닫기
        </button>
      </div>
    </div>
  );
}

function HotlineItem({ name, number }: { name: string; number: string }) {
  return (
    <a
      href={`tel:${number.replace(/-/g, "")}`}
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        textDecoration: "none",
        padding: "10px 16px",
        borderRadius: 12,
        background: "rgba(192,57,43,0.06)",
        border: "1px solid rgba(192,57,43,0.12)",
      }}
    >
      <span
        style={{
          fontSize: 13,
          color: "#5a3e2b",
          fontFamily: "var(--font-geist-sans), sans-serif",
        }}
      >
        {name}
      </span>
      <span
        style={{
          fontSize: 18,
          color: "#c0392b",
          fontWeight: 700,
          fontFamily: "var(--font-geist-sans), sans-serif",
          letterSpacing: "0.03em",
        }}
      >
        {number}
      </span>
    </a>
  );
}
