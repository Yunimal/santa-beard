"use client";
import { useState, useEffect } from "react";
import { useGameStore } from "@/stores/gameStore";
import { PaperLines } from "./LetterOverlay";
import { OverlayDebugLabel } from "./OverlayDebugLabel";
import { devLog } from "@/lib/devMode";
import { ShareSheet } from "./ShareSheet";
import { playTick } from "@/lib/sfxAudio";
import { SaveWishButton } from "./SaveWishButton";
import { LETTER_FONT, UI_FONT } from "@/lib/fonts";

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
          fontFamily: LETTER_FONT,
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
        fontFamily: UI_FONT,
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
  const wish               = useGameStore((s) => s.wish);
  const wishType           = useGameStore((s) => s.wishType);
  const thickPct           = useGameStore((s) => s.thickPct);
  const curlPct            = useGameStore((s) => s.curlPct);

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

  useEffect(() => {
    devLog(`[오버레이] FinishOverlay mount, phase=${useGameStore.getState().phase}`);
    return () => devLog(`[오버레이] FinishOverlay unmount, phase=${useGameStore.getState().phase}`);
  }, []);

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
          fontFamily: LETTER_FONT,
          animation: visible ? "receiptEnter 0.5s ease-out forwards" : "none",
        }}
      >
        <PaperLines lineHeight={32} />
        <OverlayDebugLabel name="FinishOverlay" phase={phase} />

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
                {(wishId ?? pullNumber).toLocaleString()}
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
        {/* 작은 안내 문구 */}
        <p
          style={{
            fontSize: 12,
            color: "#a08060",
            textAlign: "center",
            margin: "0 0 2px",
            fontFamily: UI_FONT,
          }}
        >
          답장이 오면 이 링크로 확인할 수 있어요
        </p>

        {/* 1. 답장 알림받기 (primary) */}
        <SaveWishButton wishId={wishId} ownerToken={ownerToken} />

        {/* 2. 친구도 산타로 부르기 (secondary outline) */}
        <button
          onPointerDown={() => playTick()}
          onClick={() => setShareOpen(true)}
          style={{
            width: "100%",
            padding: "13px 0",
            borderRadius: 24,
            border: "1.5px solid rgba(165,140,100,0.5)",
            background: "transparent",
            color: "#7a5c3f",
            fontSize: 15,
            fontWeight: 600,
            fontFamily: UI_FONT,
            cursor: "pointer",
            touchAction: "manipulation",
          }}
        >
          친구도 산타로 부르기
        </button>
      </div>

      {/* 소원 또 빌기 — 작은 텍스트 링크 */}
      <button
        onPointerDown={() => playTick()}
        onClick={restartFromWriting}
        style={{
          marginTop: 12,
          background: "none",
          border: "none",
          padding: "4px 8px",
          fontSize: 13,
          color: "#a08060",
          fontFamily: UI_FONT,
          cursor: "pointer",
          touchAction: "manipulation",
          textDecoration: "underline",
          textUnderlineOffset: 3,
        }}
      >
        소원 또 빌기
      </button>

      {toast && <Toast message={toast} />}
      {shareOpen && (
        <ShareSheet
          wishId={wishId}
          wish={wish}
          wishType={wishType}
          thickPct={thickPct}
          curlPct={curlPct}
          strandThickness={strandThickness}
          strandCurl={strandCurl}
          onClose={() => setShareOpen(false)}
        />
      )}
    </div>
  );
}
