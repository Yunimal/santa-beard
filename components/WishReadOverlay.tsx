"use client";
import { useState, useEffect, useRef } from "react";
import { useGameStore } from "@/stores/gameStore";
import { getDeviceId } from "@/lib/deviceId";
import { PaperLines } from "./LetterOverlay";
import { CrisisOverlay } from "./CrisisOverlay";

type AnimState = "entering" | "floating" | "flying" | "dismissing" | "gone";
type ReplyError = "full" | "retry" | "abusive" | "crisis" | null;

const MAX_REPLY = 100;

export function WishReadOverlay() {
  const phase           = useGameStore((s) => s.phase);
  const selectedWish    = useGameStore((s) => s.selectedWish);
  const startReplying   = useGameStore((s) => s.startReplying);
  const dismissWish     = useGameStore((s) => s.dismissWish);
  const beginSendReply  = useGameStore((s) => s.beginSendReply);
  const advanceToFinish = useGameStore((s) => s.advanceToFinish);
  const setReplyResult  = useGameStore((s) => s.setReplyResult);

  const [animState, setAnimState] = useState<AnimState>("entering");
  const [replyText, setReplyText] = useState("");
  const [sending, setSending]     = useState(false);
  const [replyError, setReplyError] = useState<ReplyError>(null);
  const dismissFiredRef = useRef(false);
  const textareaRef     = useRef<HTMLTextAreaElement>(null);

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

  // 답장 입력창 자동 포커스
  useEffect(() => {
    if (phase !== "replying") return;
    const t = setTimeout(() => textareaRef.current?.focus(), 80);
    return () => clearTimeout(t);
  }, [phase]);

  // 답장 crisis 오버레이 (편지 위에 표시)
  if (replyError === "crisis") {
    return <CrisisOverlay onClose={() => { setReplyError(null); advanceToFinish(); }} />;
  }

  // 편지를 보여줄 phase: reading, replying, sending_reply(날아가는 중)
  const isActive = phase === "reading" || phase === "replying" || phase === "sending_reply";
  if (!isActive || animState === "gone") return null;

  const isReplying = phase === "replying";

  const getAnimation = (): string => {
    if (animState === "flying")     return "letterReplyFly 1.1s ease-in forwards";
    if (animState === "dismissing") return "letterDismiss 0.65s ease-in forwards";
    if (animState === "floating")   return "letterFloat 3.4s ease-in-out infinite";
    return "none";
  };

  const handleDismiss = () => {
    if (dismissFiredRef.current || sending) return;
    dismissFiredRef.current = true;
    setAnimState("dismissing");

    // 예약 해제 fire-and-forget (실패해도 연출은 그대로 진행)
    const deviceId     = getDeviceId();
    const targetWishId = selectedWish?.id;
    if (targetWishId) {
      fetch("/api/release", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ device_id: deviceId, target_wish_id: targetWishId }),
      }).catch(() => {});
    }

    setTimeout(() => { dismissWish(); }, 700);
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

    try {
      const res = await fetch("/api/replies", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          device_id:       deviceId,
          my_wish_id:      myWishId,
          target_wish_id:  targetWishId,
          text:            replyText.trim(),
        }),
      });

      const data = await res.json() as { error?: string; brightnessIncrease?: number; replyColor?: string };

      if (!res.ok) {
        if (data.error === "full") {
          setReplyError("full");
          setTimeout(() => { advanceToFinish(); }, 2000);
        } else if (res.status === 422 && data.error === "abusive") {
          setSending(false);
          setReplyError("abusive");
        } else if (res.status === 422 && data.error === "crisis") {
          setSending(false);
          setReplyError("crisis");
        } else {
          setSending(false);
          setReplyError("retry");
        }
        return;
      }

      // 성공 → 결과 저장 후 편지 날아가는 애니메이션 시작
      setReplyResult(data.brightnessIncrease ?? 0, data.replyColor ?? "red");
      beginSendReply();
    } catch {
      setSending(false);
      setReplyError("retry");
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0, left: 0, right: 0,
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        paddingBottom: isReplying ? "36dvh" : 0,
        transition: "padding-bottom 0.3s ease",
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
          padding: "28px 26px 24px",
          pointerEvents: "auto",
          animation: getAnimation(),
          opacity: animState === "entering" ? 0 : 1,
          transition: animState === "entering" ? "opacity 0.5s" : undefined,
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
        }}
      >
        <PaperLines lineHeight={32} />

        <div style={{ position: "relative", zIndex: 1 }}>
          {/* 헤더 */}
          <p
            style={{
              fontSize: 11,
              color: "#b09070",
              marginBottom: 14,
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
              margin: "0 0 20px",
              fontFamily: "inherit",
              minHeight: 56,
            }}
          >
            {selectedWish?.text}
          </p>

          {/* 질문 */}
          <p
            style={{
              fontSize: 14,
              color: "#7a5c3f",
              margin: "0 0 20px",
              lineHeight: 1.6,
              textAlign: "center",
              fontFamily: "inherit",
            }}
          >
            이 사람의 산타가 되어주겠습니까?
          </p>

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
                : replyError === "abusive"
                  ? "산타가 전할 수 없는 답장이에요. 따뜻한 말로 다시 써주세요."
                  : "산타가 잠깐 자리를 비웠어요. 다시 보내주세요"}
            </p>
          )}

          {/* 답장 입력칸 (replying phase) */}
          {phase === "replying" && (
            <div style={{ marginBottom: 6 }}>
              <textarea
                ref={textareaRef}
                value={replyText}
                onChange={(e) => {
                  if (replyError === "abusive") setReplyError(null);
                  setReplyText(e.target.value.slice(0, MAX_REPLY));
                }}
                placeholder="따뜻한 한 마디를 남겨주세요"
                rows={3}
                disabled={sending || replyError === "full"}
                style={{
                  width: "100%",
                  resize: "none",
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
                  opacity: sending ? 0.6 : 1,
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
                  onClick={handleSendReply}
                  disabled={!replyText.trim() || sending || replyError === "full"}
                  style={{
                    padding: "9px 22px",
                    borderRadius: 20,
                    border: "none",
                    background: (!replyText.trim() || sending || replyError === "full")
                      ? "rgba(0,0,0,0.08)"
                      : "#c0392b",
                    color: (!replyText.trim() || sending || replyError === "full")
                      ? "#bbb"
                      : "white",
                    fontSize: 14,
                    fontWeight: 700,
                    fontFamily: "var(--font-geist-sans), sans-serif",
                    cursor: (!replyText.trim() || sending || replyError === "full")
                      ? "default"
                      : "pointer",
                    touchAction: "manipulation",
                  }}
                >
                  {sending ? "보내는 중..." : "보내기"}
                </button>
              </div>
            </div>
          )}

          {/* 버튼 두 개 (reading phase) */}
          {phase === "reading" && (
            <div style={{ display: "flex", gap: 10 }}>
              <button
                onClick={startReplying}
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
          )}
        </div>
      </div>
    </div>
  );
}
