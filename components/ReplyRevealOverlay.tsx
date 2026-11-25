"use client";
import { useEffect, useRef, useState } from "react";
import { useGameStore } from "@/stores/gameStore";
import { startReplyReveal, resetReplyReveal, revealParams, startDismissReveal } from "@/lib/replyRevealStore";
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
  const [dismissing,  setDismissing]  = useState(false);

  const finishedRef   = useRef(false);
  const replyColorRef = useRef(replyColor);
  useEffect(() => { replyColorRef.current = replyColor; }, [replyColor]);

  const isActive = (phase === "replied" && myWishReplied) || previewReveal;

  const handleFinish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    devLog("[연출] 탭 → 페이드아웃 시작");
    setDismissing(true);
    startDismissReveal();
    setTimeout(() => {
      devLog("[연출] 페이드아웃 끝 → 카메라 이동 시작");
      if (!useGameStore.getState().previewReveal) {
        useGameStore.getState().completeReveal();
      } else {
        useGameStore.getState().setPreviewReveal(false);
      }
    }, 300);
  };
  const handleFinishRef = useRef(handleFinish);
  useEffect(() => { handleFinishRef.current = handleFinish; });

  useEffect(() => {
    if (!isActive) {
      setShowText(false);
      setDismissable(false);
      setDismissing(false);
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
        pointerEvents: (dismissable && !dismissing) ? "auto" : "none",
        cursor:        (dismissable && !dismissing) ? "pointer" : "default",
      }}
    >
      {/* 텍스트: 수염 아래, 화면 가운데보다 살짝 아래 (어둡기 막은 HUD WebGL 씬에서 처리) */}
      {showText && (
        <div
          style={{
            position:         "absolute",
            top:              "calc(58% + var(--reveal-offset-y, 5.0%))",
            left:             "50%",
            transform:        "translate(-50%, -50%)",
            display:          "flex",
            flexDirection:    "column",
            alignItems:       "center",
            gap:              20,
            pointerEvents:    "none",
            userSelect:       "none",
            WebkitUserSelect: "none" as React.CSSProperties["WebkitUserSelect"],
            opacity:          dismissing ? 0 : 1,
            transition:       "opacity 0.3s ease-out",
          }}
        >
          {/* 강화 성공! — 세 레이어: 검정 외곽선 + 금속 금 그라데이션 + 반짝임 */}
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
              filter:        "drop-shadow(0 0 10px rgba(255,170,0,0.75))",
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
            {/* 앞 레이어: 금속 금색 그라데이션 */}
            <span
              style={{
                position:             "relative",
                background:           "linear-gradient(to bottom, #3c1e00 0%, #9c6008 10%, #f7e050 27%, #b08015 42%, #f4c030 58%, #784800 76%, #b08015 88%, #c89020 100%)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor:  "transparent",
                color:                "transparent",
              } as React.CSSProperties}
            >강화 성공!</span>
            {/* 반짝임 레이어: 등장 후 왼→오른 한 번 */}
            <span
              aria-hidden
              style={{
                position:             "absolute",
                top:                  0,
                left:                 0,
                background:           "linear-gradient(105deg, transparent 30%, rgba(255,252,215,0.92) 50%, transparent 70%)",
                backgroundSize:       "200% 100%",
                backgroundPosition:   "200% 0",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor:  "transparent",
                color:                "transparent",
                animation:            "beardShimmer 0.8s ease-out 0.5s 1 forwards",
                pointerEvents:        "none",
                userSelect:           "none",
                WebkitUserSelect:     "none" as React.CSSProperties["WebkitUserSelect"],
              } as React.CSSProperties}
            >강화 성공!</span>
          </div>

          {/* Christmas Beard +1 — 빨강→초록 그라데이션 + 은은한 glow */}
          <div
            style={{
              fontFamily:           "'Great Vibes', cursive",
              fontWeight:           400,
              fontSize:             "clamp(26px, 7vw, 36px)",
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
              fontSize:      14,
              color:         "rgba(255,255,255,0.95)",
              textShadow:    "0 1px 6px rgba(0,0,0,0.9)",
              fontFamily:    "var(--font-geist-sans), sans-serif",
              animation:     "replyRevealSubFadeIn 0.5s ease-out 0.4s forwards, tapContinueBlink 3s ease-in-out 0.9s infinite",
              opacity:       0,
              whiteSpace:    "nowrap",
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
