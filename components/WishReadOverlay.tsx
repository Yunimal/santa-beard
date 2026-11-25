"use client";
import { useState, useEffect, useRef } from "react";
import { useGameStore } from "@/stores/gameStore";
import { getDeviceId } from "@/lib/deviceId";
import { devHeaders, devLog } from "@/lib/devMode";
import { OverlayDebugLabel } from "./OverlayDebugLabel";
import { retryFetch } from "@/lib/networkUtils";
import { PaperLines } from "./LetterOverlay";
import { CrisisOverlay } from "./CrisisOverlay";
import { playTick } from "@/lib/sfxAudio";
import { markRevealPending } from "@/lib/replyRevealStore";

type AnimState = "entering" | "floating" | "flying" | "returning" | "dismissing" | "gone";
type ReplyError = "full" | "retry" | "abusive" | "crisis" | "daily_limit" | null;
type ReportFlow = null | "selecting" | "submitting" | "reported";

const MAX_REPLY = 100;

const REPORT_REASONS = [
  { value: "abusive",      label: "욕설·불쾌한 내용" },
  { value: "personal_info", label: "개인정보 노출" },
  { value: "etc",          label: "기타" },
] as const;

export function WishReadOverlay() {
  const phase           = useGameStore((s) => s.phase);
  const selectedWish    = useGameStore((s) => s.selectedWish);
  const startReplying   = useGameStore((s) => s.startReplying);
  const dismissWish     = useGameStore((s) => s.dismissWish);
  const beginSendReply  = useGameStore((s) => s.beginSendReply);
  const revertSendReply = useGameStore((s) => s.revertSendReply);
  const advanceToFinish = useGameStore((s) => s.advanceToFinish);
  const setReplyResult  = useGameStore((s) => s.setReplyResult);

  const [animState, setAnimState] = useState<AnimState>("entering");
  const [inputFocused, setInputFocused] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending]     = useState(false);
  const [replyError, setReplyError] = useState<ReplyError>(null);
  const [reportFlow, setReportFlow] = useState<ReportFlow>(null);
  const [selectedReason, setSelectedReason] = useState("");
  // 답장 입력 모드 전환 — phase 대신 이 state로 아래쪽 섹션 애니메이션 제어
  const [showInput, setShowInput] = useState(
    () => phase === "replying" || phase === "sending_reply"
  );
  const dismissFiredRef = useRef(false);
  const inputRef        = useRef<HTMLInputElement>(null);

  const [vpH, setVpH]       = useState(0);
  const [vpTop, setVpTop]   = useState(0);
  const [vpHMax, setVpHMax] = useState(0);

  // 마운트 직후 fade-in
  useEffect(() => {
    const t = setTimeout(() => setAnimState("floating"), 60);
    return () => clearTimeout(t);
  }, []);

  // "sending_reply" → 편지 바닥 수염 쪽으로 날아가는 애니메이션
  useEffect(() => {
    if (phase !== "sending_reply") return;
    setAnimState("flying");
  }, [phase]);

  // 답장 입력창 자동 포커스 — 아래쪽 애니메이션(0.3s) 완료 후
  useEffect(() => {
    if (!showInput) return;
    const t = setTimeout(() => inputRef.current?.focus(), 320);
    return () => clearTimeout(t);
  }, [showInput]);

  useEffect(() => {
    devLog(`[오버레이] WishReadOverlay mount, phase=${useGameStore.getState().phase}`);
    return () => devLog(`[오버레이] WishReadOverlay unmount, phase=${useGameStore.getState().phase}`);
  }, []);

  // 키보드 올라올 때 실제 보이는 영역 추적
  useEffect(() => {
    const vv = window.visualViewport;
    const update = () => {
      const h   = vv ? vv.height    : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      setVpH(h);
      setVpTop(top);
      setVpHMax(prev => Math.max(prev, h));
    };
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
    };
  }, []);

  // 답장 crisis 오버레이
  if (replyError === "crisis") {
    return <CrisisOverlay onClose={() => { setReplyError(null); advanceToFinish(); }} />;
  }

  const isActive = phase === "reading" || phase === "replying" || phase === "sending_reply";
  if (!isActive || animState === "gone") return null;

  // showInput 도 포함 — 키보드 열림 감지를 phase 전환 직후부터 정확히 추적
  const isReplying   = showInput || phase === "replying" || phase === "sending_reply";
  const keyboardOpen = isReplying && vpHMax > 0 && vpH < vpHMax - 100;

  const getAnimation = (): string => {
    if (animState === "flying")     return "letterReplyFly 1.1s ease-in forwards";
    if (animState === "returning")  return "letterReplyReturn 0.9s ease-out forwards";
    if (animState === "dismissing") return "letterDismiss 0.65s ease-in forwards";
    if (animState === "floating" && inputFocused) return "none";
    if (animState === "floating")   return "letterFloat 3.4s ease-in-out infinite";
    return "none";
  };

  const triggerDismiss = () => {
    if (dismissFiredRef.current) return;
    dismissFiredRef.current = true;

    const targetWishId = selectedWish?.id;
    if (targetWishId) {
      fetch("/api/release", {
        method:  "POST",
        headers: { "Content-Type": "application/json", ...devHeaders() },
        body:    JSON.stringify({ device_id: getDeviceId(), target_wish_id: targetWishId }),
      }).catch(() => {});
    }

    setAnimState("dismissing");
    setTimeout(() => dismissWish(), 700);
  };

  const handleDismiss = () => {
    if (sending) return;
    triggerDismiss();
  };

  // 답장 보내기 버튼 → 아래쪽만 부드럽게 교체
  const handleStartReplying = () => {
    setShowInput(true);
    startReplying();
  };

  const handleReport = async (reason: string) => {
    const targetWishId = selectedWish?.id;
    if (!targetWishId) { setReportFlow(null); return; }

    setReportFlow("submitting");
    try {
      await fetch("/api/reports", {
        method:  "POST",
        headers: { "Content-Type": "application/json", ...devHeaders() },
        body:    JSON.stringify({
          device_id:   getDeviceId(),
          target_type: "wish",
          target_id:   targetWishId,
          reason,
        }),
      });
    } catch {}

    setReportFlow("reported");
    setTimeout(() => triggerDismiss(), 1500);
  };

  const handleSendReply = async () => {
    if (!replyText.trim() || sending) return;
    setSending(true);
    setReplyError(null);

    const deviceId     = getDeviceId();
    const myWishId     = useGameStore.getState().wishId;
    const targetWishId = selectedWish?.id;

    if (!myWishId || !targetWishId) {
      setSending(false);
      setReplyError("retry");
      return;
    }

    setAnimState("flying");
    beginSendReply();

    const returnWithError = (errorType: ReplyError, finishDelay?: number) => {
      revertSendReply();
      setAnimState("returning");
      setTimeout(() => {
        setSending(false);
        setAnimState("floating");
        setReplyError(errorType);
      }, 900);
      if (finishDelay != null) {
        setTimeout(() => advanceToFinish(), 900 + finishDelay);
      }
    };

    try {
      const res = await retryFetch("/api/replies", {
        method:  "POST",
        headers: { "Content-Type": "application/json", ...devHeaders() },
        body:    JSON.stringify({
          device_id:       deviceId,
          my_wish_id:      myWishId,
          target_wish_id:  targetWishId,
          text:            replyText.trim(),
        }),
      });

      const data = await res.json() as { error?: string; brightnessIncrease?: number; replyColor?: string };

      if (!res.ok) {
        devLog(`[네트워크] /api/replies / HTTP ${res.status} error=${data.error}`);
        if (data.error === "full") {
          returnWithError("full", 2000);
        } else if (res.status === 429 && data.error === "daily_limit") {
          returnWithError("daily_limit", 2500);
        } else if (res.status === 422 && data.error === "abusive") {
          returnWithError("abusive");
        } else if (res.status === 422 && data.error === "crisis") {
          revertSendReply();
          setAnimState("returning");
          setTimeout(() => {
            setSending(false);
            setReplyError("crisis");
          }, 900);
        } else {
          returnWithError("retry");
        }
        return;
      }

      markRevealPending(); // phase="replied" 카메라 판단 전에 플래그 설정
      setReplyResult(data.replyColor === "green" ? "green" : "red");
    } catch {
      const currentPhase = useGameStore.getState().phase;
      if (currentPhase === "sending_reply" || currentPhase === "replying") {
        returnWithError("retry");
      }
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        top: keyboardOpen ? vpTop : 0,
        left: 0, right: 0,
        height: keyboardOpen ? `${vpH}px` : "100dvh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 410,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          position: "relative",
          width: "min(88vw, 360px)",
          backgroundColor: "#fdf8ef",
          borderRadius: 12,
          boxShadow:
            "0 10px 40px rgba(0,0,0,0.11), 0 2px 8px rgba(0,0,0,0.07), 0 0 0 1px rgba(180,150,100,0.08)",
          // padding 고정 — phase 전환 시 카드 크기/위치가 튀지 않도록
          padding: keyboardOpen ? "10px 24px 10px" : "20px 24px 14px",
          pointerEvents: "auto",
          animation: getAnimation(),
          opacity: animState === "entering" ? 0 : 1,
          transition: animState === "entering"
            ? "opacity 0.5s"
            : (inputFocused ? "transform 0.3s ease" : undefined),
          ...(inputFocused && animState === "floating"
            ? { transform: "translateY(0) rotate(-0.3deg)" }
            : {}),
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
        }}
      >
        <PaperLines lineHeight={32} />
        <OverlayDebugLabel name="WishReadOverlay" phase={phase} />

        <div style={{ position: "relative", zIndex: 1 }}>
          {/* 헤더 */}
          <p
            style={{
              fontSize: 11,
              color: "#b09070",
              marginBottom: keyboardOpen ? 6 : 14,
              fontFamily: "var(--font-geist-sans), sans-serif",
            }}
          >
            수염 No.{selectedWish?.displayId}의 주인이 빈 소원
          </p>

          {/* 소원 내용 */}
          <p
            style={{
              fontSize: 20,
              color: "#2d1a0e",
              lineHeight: 1.75,
              margin: keyboardOpen ? "0 0 8px" : "0 0 20px",
              fontFamily: "inherit",
              minHeight: keyboardOpen ? 0 : 56,
            }}
          >
            {selectedWish?.text}
          </p>

          {/* ── 아래쪽 섹션 A: 질문 + 버튼 (부드럽게 사라짐) ── */}
          <div
            style={{
              display: "grid",
              gridTemplateRows: showInput ? "0fr" : "1fr",
              transition: "grid-template-rows 0.3s ease",
            }}
          >
            <div
              style={{
                overflow: "hidden",
                opacity: showInput ? 0 : 1,
                transition: "opacity 0.2s ease",
                pointerEvents: showInput ? "none" : "auto",
              }}
            >
              {/* 질문 */}
              <p
                style={{
                  fontSize: 16,
                  color: "#7a5c3f",
                  margin: "0 0 20px",
                  lineHeight: 1.6,
                  textAlign: "center",
                  fontFamily: "inherit",
                }}
              >
                이 사람의 산타가 되어주겠습니까?
              </p>

              {/* 신고 완료 */}
              {reportFlow === "reported" && (
                <p
                  style={{
                    textAlign: "center",
                    fontSize: 14,
                    color: "#7a5c3f",
                    margin: 0,
                    fontFamily: "var(--font-geist-sans), sans-serif",
                  }}
                >
                  신고했어요. 산타가 확인할게요
                </p>
              )}

              {/* 신고 이유 선택 */}
              {(reportFlow === "selecting" || reportFlow === "submitting") && (
                <div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
                    {REPORT_REASONS.map((r) => (
                      <button
                        key={r.value}
                        onClick={() => setSelectedReason(r.value)}
                        disabled={reportFlow === "submitting"}
                        style={{
                          padding: "9px 14px",
                          borderRadius: 10,
                          border: selectedReason === r.value
                            ? "1.5px solid rgba(165,140,100,0.7)"
                            : "1.5px solid rgba(165,140,100,0.25)",
                          background: selectedReason === r.value
                            ? "rgba(165,140,100,0.1)"
                            : "transparent",
                          color: "#5a3e2b",
                          fontSize: 13,
                          fontFamily: "var(--font-geist-sans), sans-serif",
                          cursor: reportFlow === "submitting" ? "default" : "pointer",
                          textAlign: "left",
                          touchAction: "manipulation",
                        }}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button
                      onClick={() => handleReport(selectedReason)}
                      disabled={!selectedReason || reportFlow === "submitting"}
                      style={{
                        flex: 1,
                        padding: "11px 0",
                        borderRadius: 20,
                        border: "none",
                        background: (!selectedReason || reportFlow === "submitting")
                          ? "rgba(0,0,0,0.08)"
                          : "#c0392b",
                        color: (!selectedReason || reportFlow === "submitting") ? "#bbb" : "white",
                        fontSize: 14,
                        fontWeight: 700,
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        cursor: (!selectedReason || reportFlow === "submitting") ? "default" : "pointer",
                        touchAction: "manipulation",
                      }}
                    >
                      {reportFlow === "submitting" ? "신고 중..." : "신고하기"}
                    </button>
                    <button
                      onClick={() => { setReportFlow(null); setSelectedReason(""); }}
                      disabled={reportFlow === "submitting"}
                      style={{
                        flex: 1,
                        padding: "11px 0",
                        borderRadius: 20,
                        border: "1.5px solid rgba(165,140,100,0.4)",
                        background: "transparent",
                        color: "#7a5c3f",
                        fontSize: 14,
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        cursor: reportFlow === "submitting" ? "default" : "pointer",
                        touchAction: "manipulation",
                      }}
                    >
                      취소
                    </button>
                  </div>
                </div>
              )}

              {/* 기본 버튼 + 작은 신고 */}
              {reportFlow === null && (
                <>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button
                      onPointerDown={() => playTick()}
                      onClick={handleStartReplying}
                      style={{
                        flex: 1,
                        padding: "11px 0",
                        borderRadius: 20,
                        border: "none",
                        background: "#c0392b",
                        color: "white",
                        fontSize: 14,
                        fontWeight: 700,
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        cursor: "pointer",
                        touchAction: "manipulation",
                      }}
                    >
                      답장 보내기
                    </button>
                    <button
                      onPointerDown={() => playTick()}
                      onClick={handleDismiss}
                      style={{
                        flex: 1,
                        padding: "11px 0",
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
                      내려놓기
                    </button>
                  </div>
                  <div style={{ textAlign: "center", marginTop: 10 }}>
                    <button
                      onClick={() => setReportFlow("selecting")}
                      style={{
                        background: "none",
                        border: "none",
                        padding: "2px 8px",
                        fontSize: 11,
                        color: "rgba(100,80,60,0.38)",
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        cursor: "pointer",
                        touchAction: "manipulation",
                      }}
                    >
                      신고
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* ── 아래쪽 섹션 B: 답장 입력 (부드럽게 등장) ── */}
          <div
            style={{
              display: "grid",
              gridTemplateRows: showInput ? "1fr" : "0fr",
              transition: "grid-template-rows 0.3s ease 0.05s",
            }}
          >
            <div
              style={{
                overflow: "hidden",
                opacity: showInput ? 1 : 0,
                transition: "opacity 0.2s ease 0.1s",
              }}
            >
              {/* 오류 메시지 */}
              {replyError && (
                <p
                  style={{
                    fontSize: 13,
                    color: "#c0392b",
                    textAlign: "center",
                    lineHeight: 1.5,
                    margin: "0 0 12px",
                    fontFamily: "var(--font-geist-sans), sans-serif",
                  }}
                >
                  {replyError === "full"
                    ? "앗, 다른 산타들이 먼저 답장을 다 채웠어요"
                    : replyError === "daily_limit"
                      ? "오늘은 산타 수염이 너무 아파요. 내일 다시 와주세요"
                      : replyError === "abusive"
                        ? "산타가 전할 수 없는 답장이에요. 따뜻한 말로 다시 써주세요."
                        : "산타가 잠깐 자리를 비웠어요. 다시 보내주세요"}
                </p>
              )}

              {/* 입력칸 — floating 상태일 때만 렌더 (날아가는 중엔 불필요) */}
              {animState === "floating" && (
                <div style={{ marginBottom: 0 }}>
                  <input
                    ref={inputRef}
                    type="text"
                    value={replyText}
                    onChange={(e) => {
                      if (replyError === "abusive") setReplyError(null);
                      setReplyText(e.target.value.slice(0, MAX_REPLY));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        handleSendReply();
                      }
                    }}
                    onFocus={() => setInputFocused(true)}
                    onBlur={() => setInputFocused(false)}
                    placeholder="따뜻한 한 마디를 남겨주세요"
                    disabled={replyError === "full" || replyError === "daily_limit"}
                    style={{
                      width: "100%",
                      border: "none",
                      borderBottom: "1.5px solid rgba(165,140,100,0.35)",
                      background: "transparent",
                      outline: "none",
                      fontSize: 17,
                      lineHeight: "32px",
                      fontFamily: "inherit",
                      color: "#2d1a0e",
                      padding: "0 2px",
                      boxSizing: "border-box",
                      caretColor: "#c0392b",
                      touchAction: "manipulation",
                    }}
                  />
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginTop: 10,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        color: MAX_REPLY - replyText.length <= 20 ? "#c0392b" : "#b09070",
                        fontFamily: "var(--font-geist-sans), sans-serif",
                      }}
                    >
                      {MAX_REPLY - replyText.length}자 남음
                    </span>
                    <button
                      onPointerDown={() => playTick()}
                      onClick={handleSendReply}
                      disabled={!replyText.trim() || replyError === "full" || replyError === "daily_limit"}
                      style={{
                        padding: "9px 22px",
                        borderRadius: 20,
                        border: "none",
                        background: (!replyText.trim() || replyError === "full" || replyError === "daily_limit")
                          ? "rgba(0,0,0,0.08)"
                          : "#c0392b",
                        color: (!replyText.trim() || replyError === "full" || replyError === "daily_limit")
                          ? "#bbb"
                          : "white",
                        fontSize: 14,
                        fontWeight: 700,
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        cursor: (!replyText.trim() || replyError === "full" || replyError === "daily_limit")
                          ? "default"
                          : "pointer",
                        touchAction: "manipulation",
                      }}
                    >
                      보내기
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
