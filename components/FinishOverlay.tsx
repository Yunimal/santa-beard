"use client";
import { useState, useEffect } from "react";
import { useGameStore } from "@/stores/gameStore";
import { PaperLines } from "./LetterOverlay";
import { ShareSheet } from "./ShareSheet";
import { SaveWishButton } from "./SaveWishButton";

// 미니 수염 SVG: curl(0=직모, 1=곱슬), thickness(0=가는, 1=굵은)
function MiniStrand({ thickness, curl }: { thickness: number; curl: number }) {
  const W = 36, H = 76;
  const cx = W / 2;
  const steps = 60;
  const amp = curl * W * 0.4;
  const freq = 2 + curl * 2.5;

  let d = "";
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = cx + amp * Math.sin(t * freq * Math.PI * 2);
    const y = 4 + t * (H - 8);
    d += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }

  const strokeW = 1.8 + thickness * 5;

  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      style={{ overflow: "visible", animation: "beardFloat 3.2s ease-in-out infinite" }}
    >
      <path
        d={d}
        fill="none"
        stroke="#c8b49a"
        strokeWidth={strokeW}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// 말풍선 (꼬리가 아래쪽을 향함)
function SpeechBubble({ text }: { text: string }) {
  return (
    <div style={{ position: "relative", marginBottom: 10 }}>
      <div
        style={{
          background: "#fff",
          border: "1.5px solid rgba(165,140,100,0.22)",
          borderRadius: 14,
          padding: "10px 18px",
          maxWidth: "min(84vw, 310px)",
          textAlign: "center",
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
          fontSize: 14,
          color: "#5a3e2b",
          lineHeight: 1.65,
          boxShadow: "0 2px 10px rgba(0,0,0,0.07)",
        }}
      >
        {text}
      </div>
      {/* 꼬리 테두리 */}
      <div
        style={{
          position: "absolute",
          bottom: -9,
          left: "50%",
          transform: "translateX(-50%)",
          width: 0,
          height: 0,
          borderLeft: "9px solid transparent",
          borderRight: "9px solid transparent",
          borderTop: "9px solid rgba(165,140,100,0.22)",
        }}
      />
      {/* 꼬리 채우기 */}
      <div
        style={{
          position: "absolute",
          bottom: -7,
          left: "50%",
          transform: "translateX(-50%)",
          width: 0,
          height: 0,
          borderLeft: "8px solid transparent",
          borderRight: "8px solid transparent",
          borderTop: "8px solid #fff",
        }}
      />
    </div>
  );
}

// 토스트
function Toast({ message }: { message: string }) {
  return (
    <div
      style={{
        position: "fixed",
        bottom: "10%",
        left: "50%",
        transform: "translateX(-50%)",
        background: "rgba(45,26,14,0.82)",
        color: "#fff",
        padding: "10px 24px",
        borderRadius: 22,
        fontSize: 14,
        whiteSpace: "nowrap",
        zIndex: 700,
        pointerEvents: "none",
        fontFamily: "var(--font-geist-sans), sans-serif",
      }}
    >
      {message}
    </div>
  );
}

export function FinishOverlay() {
  const phase              = useGameStore((s) => s.phase);
  const strandDismissed    = useGameStore((s) => s.strandDismissed);
  const pullNumber         = useGameStore((s) => s.pullNumber);
  const strandThickness    = useGameStore((s) => s.strandThickness);
  const strandCurl         = useGameStore((s) => s.strandCurl);
  const restartFromWriting = useGameStore((s) => s.restartFromWriting);
  const ownerToken         = useGameStore((s) => s.ownerToken);
  const wishId             = useGameStore((s) => s.wishId);

  const [visible, setVisible]       = useState(false);
  const [toast, setToast]           = useState<string | null>(null);
  const [shareOpen, setShareOpen]   = useState(false);

  useEffect(() => {
    if (phase !== "finish") { setVisible(false); return; }
    const t = setTimeout(() => setVisible(true), 80);
    return () => clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  if (phase !== "finish") return null;


  const speechText = strandDismissed ? "...내 수염만 가져가고?" : null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 500,
        padding: "20px 20px 24px",
        boxSizing: "border-box",
        opacity: visible ? 1 : 0,
        transition: "opacity 0.5s",
        pointerEvents: visible ? "auto" : "none",
      }}
    >
      {/* 말풍선: 내려놓기 선택 시에만 표시 */}
      {speechText && <SpeechBubble text={speechText} />}

      {/* 영수증 */}
      <div
        style={{
          position: "relative",
          width: "min(88vw, 360px)",
          backgroundColor: "#fdf8ef",
          borderRadius: 12,
          boxShadow:
            "0 10px 40px rgba(0,0,0,0.11), 0 2px 8px rgba(0,0,0,0.07), 0 0 0 1px rgba(180,150,100,0.08)",
          padding: "20px 24px 20px",
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
          animation: visible ? "receiptEnter 0.5s ease-out forwards" : "none",
        }}
      >
        <PaperLines lineHeight={32} />

        <div style={{ position: "relative", zIndex: 1 }}>
          {/* 미니 수염 */}
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 12 }}>
            <MiniStrand thickness={strandThickness} curl={strandCurl} />
          </div>

          {/* 수염 번호 */}
          <div style={{ textAlign: "center", marginBottom: 14 }}>
            <div style={{ fontSize: 15, color: "#5a3e2b", lineHeight: 1.5 }}>
              산타의{" "}
              <span style={{ fontSize: 20, color: "#3d2b1f", fontWeight: 400, fontFamily: "inherit" }}>
                {pullNumber.toLocaleString()}
              </span>
              번째 수염
            </div>
          </div>

          {/* 본문 */}
          <p
            style={{
              fontSize: 13,
              color: "#7a5c3f",
              textAlign: "center",
              lineHeight: 1.75,
              margin: "0 0 10px",
            }}
          >
            당신의 소원은 지금 바닥 어딘가에서
            <br />누군가를 기다리고 있어요.
          </p>
          <p
            style={{
              fontSize: 11,
              color: "#b09070",
              textAlign: "center",
              margin: 0,
              fontFamily: "var(--font-geist-sans), sans-serif",
            }}
          >
            같은 브라우저로 다시 오면 내 수염을 바로 찾을 수 있어요
          </p>
        </div>
      </div>

      {/* 버튼들 */}
      <div
        style={{
          width: "min(88vw, 360px)",
          marginTop: 14,
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        {/* 1. 수염 공범 만들기 */}
        <button
          onClick={() => setShareOpen(true)}
          style={{
            width: "100%",
            padding: "14px 0",
            borderRadius: 24,
            border: "none",
            background: "#c0392b",
            color: "#fff",
            fontSize: 16,
            fontWeight: 700,
            fontFamily: "var(--font-geist-sans), sans-serif",
            cursor: "pointer",
            touchAction: "manipulation",
            boxShadow: "0 4px 14px rgba(192,57,43,0.28)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
          }}
        >
          <span>↗</span> 수염 공범 만들기
        </button>

        {/* 2. 내 수염 카톡에 저장 (카카오 없으면 숨김) */}
        <SaveWishButton wishId={wishId} ownerToken={ownerToken} />

        {/* 3. 링크 복사 */}
        <button
          onClick={async () => {
            if (!ownerToken) { setToast("소원 정보를 불러오는 중이에요"); return; }
            const origin = process.env.NEXT_PUBLIC_SITE_URL ?? window.location.origin;
            const link = `${origin}/?w=${ownerToken}`;
            try {
              await navigator.clipboard.writeText(link);
              setToast("링크가 복사됐어요");
            } catch {
              setToast("링크 복사에 실패했어요");
            }
          }}
          style={{
            width: "100%",
            padding: "12px 0",
            borderRadius: 20,
            border: "1.5px solid rgba(165,140,100,0.4)",
            background: "transparent",
            color: "#7a5c3f",
            fontSize: 14,
            fontFamily: "var(--font-geist-sans), sans-serif",
            cursor: "pointer",
            touchAction: "manipulation",
          }}
        >
          링크 복사
        </button>
        <p
          style={{
            margin: "-2px 0 0",
            textAlign: "center",
            fontSize: 11,
            color: "#b09070",
            fontFamily: "var(--font-geist-sans), sans-serif",
          }}
        >
          다른 브라우저에서도 내 수염을 찾을 수 있어요
        </p>
      </div>

      {/* 4. 소원을 또 빌기 */}
      <button
        onClick={restartFromWriting}
        style={{
          marginTop: 10,
          padding: "13px 44px",
          borderRadius: 24,
          border: "none",
          background: "#3d2b1f",
          color: "#fff",
          fontSize: 16,
          fontWeight: 600,
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
          cursor: "pointer",
          touchAction: "manipulation",
          boxShadow: "0 3px 12px rgba(61,43,31,0.3)",
        }}
      >
        소원을 또 빌기
      </button>

      {toast && <Toast message={toast} />}
      {shareOpen && (
        <ShareSheet
          wishId={wishId}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}
