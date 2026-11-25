"use client";
import { useEffect, useRef, useState } from "react";
import { useControls } from "leva";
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
      // 연출 완료 → 카메라·표정·마무리는 HomeClient revealCompleted 구독에서 처리
      useGameStore.getState().completeReveal();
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

  const { revealDim } = useControls("연출 배경", {
    revealDim: { value: 0.08, min: 0, max: 0.5, step: 0.01, label: "어둡기" },
  });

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
      <div style={{ position: "absolute", inset: 0, background: `rgba(0,0,0,${revealDim})` }} />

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
          {/* 강화 성공! — 두 레이어로 외곽 테두리 (text-stroke 겹침 문제 해결) */}
          <div
            style={{
              position:      "relative",
              display:       "inline-block",
              fontFamily:    "'Pretendard Variable', 'Pretendard', var(--font-geist-sans), sans-serif",
              fontWeight:    900,
              fontSize:      "clamp(36px, 10vw, 52px)",
              letterSpacing: "-0.02em",
              lineHeight:    1,
              whiteSpace:    "nowrap",
              animation:     "replyRevealPang 0.5s cubic-bezier(0.17,0.67,0.44,1.4) forwards",
            } as React.CSSProperties}
          >
            {/* 뒤 레이어: 검정 외곽선 */}
            <span
              aria-hidden
              style={{
                position:         "absolute",
                top:              0,
                left:             0,
                color:            "black",
                WebkitTextStroke: "8px black",
                userSelect:       "none",
                WebkitUserSelect: "none" as React.CSSProperties["WebkitUserSelect"],
              } as React.CSSProperties}
            >강화 성공!</span>
            {/* 앞 레이어: 금색 글씨 */}
            <span
              style={{
                position:   "relative",
                color:      "#f8d840",
                textShadow: "0 0 22px rgba(255,210,60,0.9), 0 0 44px rgba(255,160,0,0.55)",
              }}
            >강화 성공!</span>
          </div>

          {/* Christmas Beard +1 — 빨강→초록 그라데이션 + 은은한 glow */}
          <div
            style={{
              fontFamily:           "'Great Vibes', cursive",
              fontWeight:           400,
              fontSize:             "clamp(22px, 6vw, 30px)",
              background:           "linear-gradient(to right, #D40004 0%, #1A8539 100%)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor:  "transparent",
              filter:               "drop-shadow(0 0 5px rgba(212,0,4,0.5)) drop-shadow(0 0 5px rgba(26,133,57,0.5))",
              animation:            "replyRevealSubFadeIn 0.6s ease-out 0.25s forwards",
              opacity:              0,
              whiteSpace:           "nowrap",
            } as React.CSSProperties}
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
