"use client";
import { useEffect, useRef, useState } from "react";
import { useGameStore } from "@/stores/gameStore";
import { startReplyReveal, resetReplyReveal, revealParams } from "@/lib/replyRevealStore";
import { playReceipt } from "@/lib/sfxAudio";
import { devLog } from "@/lib/devMode";

const WAIT_MS   = 300;
const RISE_MS   = 300;
const DYE_START = WAIT_MS + RISE_MS; // 600ms: 색 변화 시작, 샤라라 재생

export function ReplyRevealOverlay() {
  const phase         = useGameStore(s => s.phase);
  const myWishReplied = useGameStore(s => s.myWishReplied);
  const replyColor    = useGameStore(s => s.replyColor);
  const previewReveal = useGameStore(s => s.previewReveal);

  const [showText,    setShowText]    = useState(false);
  const [dismissable, setDismissable] = useState(false);

  const finishedRef   = useRef(false);
  const replyColorRef = useRef(replyColor);
  useEffect(() => { replyColorRef.current = replyColor; }, [replyColor]);

  const isActive = (phase === "replied" && myWishReplied) || previewReveal;

  const handleFinish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    if (!useGameStore.getState().previewReveal) {
      useGameStore.getState().advanceToFinish();
    } else {
      useGameStore.getState().setPreviewReveal(false);
    }
  };
  const handleFinishRef = useRef(handleFinish);
  useEffect(() => { handleFinishRef.current = handleFinish; });

  useEffect(() => {
    if (!isActive) {
      setShowText(false);
      setDismissable(false);
      finishedRef.current = false;
      resetReplyReveal();
      return;
    }

    finishedRef.current = false;
    const color = replyColorRef.current ?? "red";
    devLog(`[연출] 답장 성공 연출 시작 — color=${color}`);
    startReplyReveal(color);

    const textDelay = DYE_START + revealParams.dyeMs; // 수염 다 물든 시점

    const t1 = setTimeout(() => playReceipt(), DYE_START);
    // 수염이 다 물들면 텍스트 등장 + 탭 허용
    const t2 = setTimeout(() => { setShowText(true); setDismissable(true); }, textDelay);

    return () => { clearTimeout(t1); clearTimeout(t2); };
  // isActive 변경 시에만 실행
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  const handleTap = () => {
    if (dismissable) handleFinishRef.current();
  };

  if (!isActive) return null;

  return (
    <div
      onClick={handleTap}
      style={{
        position:      "fixed",
        inset:         0,
        zIndex:        480,
        pointerEvents: dismissable ? "auto" : "none",
        cursor:        dismissable ? "pointer" : "default",
      }}
    >
      {/* 반투명 배경 */}
      <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.15)" }} />

      {/* 텍스트: 수염 아래, 화면 가운데보다 살짝 아래 */}
      {showText && (
        <div
          style={{
            position:         "absolute",
            top:              "58%",
            left:             "50%",
            transform:        "translate(-50%, -50%)",
            display:          "flex",
            flexDirection:    "column",
            alignItems:       "center",
            gap:              6,
            pointerEvents:    "none",
            userSelect:       "none",
            WebkitUserSelect: "none" as React.CSSProperties["WebkitUserSelect"],
          }}
        >
          {/* 강화 성공! */}
          <div
            style={{
              fontFamily:    "'Pretendard Variable', 'Pretendard', var(--font-geist-sans), sans-serif",
              fontWeight:    900,
              fontSize:      "clamp(36px, 10vw, 52px)",
              color:         "#f8d840",
              textShadow:    [
                "0 0 20px rgba(255,210,60,0.95)",
                "0 0 40px rgba(255,170,0,0.6)",
                "2px 2px 0 rgba(80,40,0,0.55)",
                "-1px -1px 0 rgba(80,40,0,0.35)",
                "1px -1px 0 rgba(80,40,0,0.35)",
                "-1px 1px 0 rgba(80,40,0,0.35)",
              ].join(", "),
              animation:     "replyRevealPang 0.5s cubic-bezier(0.17,0.67,0.44,1.4) forwards",
              letterSpacing: "-0.02em",
              whiteSpace:    "nowrap",
            }}
          >
            강화 성공!
          </div>

          {/* Christmas Beard +1 */}
          <div
            style={{
              fontFamily: "'Great Vibes', cursive",
              fontWeight: 400,
              fontSize:   "clamp(22px, 6vw, 30px)",
              color:      "rgba(255,250,230,0.92)",
              textShadow: "0 0 14px rgba(255,220,120,0.65), 0 1px 2px rgba(0,0,0,0.35)",
              animation:  "replyRevealSubFadeIn 0.6s ease-out 0.25s forwards",
              opacity:    0,
              whiteSpace: "nowrap",
            }}
          >
            Christmas Beard +1
          </div>

          {/* 탭해서 계속 */}
          <div
            style={{
              marginTop:  14,
              fontSize:   13,
              color:      "rgba(255,250,230,0.55)",
              fontFamily: "var(--font-geist-sans), sans-serif",
              animation:  "replyRevealSubFadeIn 0.5s ease-out 0.4s forwards, tapContinueBlink 2s ease-in-out 0.9s infinite",
              opacity:    0,
              whiteSpace: "nowrap",
              letterSpacing: "0.03em",
            }}
          >
            탭해서 계속
          </div>
        </div>
      )}
    </div>
  );
}
