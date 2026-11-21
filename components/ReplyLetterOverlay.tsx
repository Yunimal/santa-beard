"use client";
import { useState, useEffect } from "react";
import { useGameStore } from "@/stores/gameStore";
import { markReplyRead } from "@/lib/deviceId";
import { PaperLines } from "./LetterOverlay";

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

function DashedDivider() {
  return (
    <div
      style={{
        borderTop: "1.5px dashed rgba(165,140,100,0.4)",
        margin: "14px 0",
      }}
    />
  );
}

export function ReplyLetterOverlay() {
  const readingMyWish      = useGameStore((s) => s.readingMyWish);
  const closeMyWishReply   = useGameStore((s) => s.closeMyWishReply);
  const restartFromWriting = useGameStore((s) => s.restartFromWriting);
  const markReplyReadInStore = useGameStore((s) => s.markReplyReadInStore);

  const [page, setPage]           = useState(0);
  const [doneReading, setDoneReading] = useState(false);
  const [toast, setToast]         = useState<string | null>(null);
  const [visible, setVisible]     = useState(false);

  useEffect(() => {
    if (!readingMyWish) {
      setVisible(false);
      return;
    }
    setPage(0);
    setDoneReading(false);
    const t = setTimeout(() => setVisible(true), 60);
    return () => clearTimeout(t);
  }, [readingMyWish]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);

  if (!readingMyWish) return null;

  const replies = readingMyWish.replies;
  const hasReplies = replies.length > 0;
  const currentReply = replies[page];
  const isLastPage = page >= replies.length - 1;

  const handleNext = () => {
    if (currentReply) {
      markReplyRead(currentReply.id);
      markReplyReadInStore(currentReply.id);
    }
    if (isLastPage) {
      setDoneReading(true);
    } else {
      setPage((p) => p + 1);
    }
  };

  const handleClose = () => {
    setVisible(false);
    setTimeout(() => closeMyWishReply(), 300);
  };

  const handleYes = () => {
    setVisible(false);
    setTimeout(() => {
      closeMyWishReply();
      restartFromWriting();
    }, 300);
  };

  const MyWishHeader = () => (
    <>
      <p
        style={{
          fontSize: 11,
          color: "#b09070",
          marginBottom: 6,
          fontFamily: "var(--font-geist-sans), sans-serif",
        }}
      >
        수염 No.{readingMyWish.id}에 담긴 나의 소원
      </p>
      <p
        style={{
          fontSize: 16,
          color: "#2d1a0e",
          lineHeight: 1.65,
          margin: "0 0 0",
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
          whiteSpace: "pre-line",
        }}
      >
        {readingMyWish.text}
      </p>
      <DashedDivider />
    </>
  );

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
        padding: "20px",
        opacity: visible ? 1 : 0,
        transition: "opacity 0.3s",
        pointerEvents: visible ? "auto" : "none",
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
          fontFamily: "var(--font-letter), 'Gaegu', cursive",
        }}
      >
        <PaperLines lineHeight={32} />
        <div style={{ position: "relative", zIndex: 1 }}>

          {!doneReading && hasReplies ? (
            <>
              <MyWishHeader />

              {/* 도착한 편지 제목 */}
              <p
                style={{
                  fontSize: 11,
                  color: "#b09070",
                  marginBottom: 10,
                  fontFamily: "var(--font-geist-sans), sans-serif",
                }}
              >
                도착한 편지
              </p>

              {/* 답장 본문 */}
              <p
                style={{
                  fontSize: 18,
                  color: "#2d1a0e",
                  lineHeight: 1.75,
                  margin: "0 0 20px",
                  fontFamily: "inherit",
                  minHeight: 72,
                  whiteSpace: "pre-line",
                }}
              >
                {currentReply.text}
              </p>

              {/* 보낸 사람 */}
              <p
                style={{
                  fontSize: 12,
                  color: "#b09070",
                  textAlign: "right",
                  margin: "0 0 20px",
                  fontFamily: "var(--font-geist-sans), sans-serif",
                }}
              >
                수염 No.{currentReply.from_wish_id}의 주인으로부터
              </p>

              {/* 페이지 + 다음 버튼 */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span
                  style={{
                    fontSize: 12,
                    color: "#b09070",
                    fontFamily: "var(--font-geist-sans), sans-serif",
                  }}
                >
                  {page + 1} / {replies.length}
                </span>
                <button
                  onClick={handleNext}
                  style={{
                    padding: "9px 22px",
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
                  {isLastPage ? "다 읽었어요" : "다음"}
                </button>
              </div>
            </>
          ) : !doneReading && !hasReplies ? (
            <>
              <MyWishHeader />

              {/* 답장 없음 */}
              <p
                style={{
                  fontSize: 15,
                  color: "#7a5c3f",
                  lineHeight: 1.75,
                  margin: "0 0 20px",
                  fontFamily: "var(--font-geist-sans), sans-serif",
                  textAlign: "center",
                }}
              >
                아직 당신의 산타가 오는 중이에요
              </p>

              <button
                onClick={handleClose}
                style={{
                  width: "100%",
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
                닫기
              </button>
            </>
          ) : (
            <>
              {/* 다 읽은 뒤 */}
              <p
                style={{
                  fontSize: 15,
                  color: "#5a3e2b",
                  textAlign: "center",
                  lineHeight: 1.75,
                  margin: "0 0 20px",
                  fontFamily: "inherit",
                }}
              >
                소원을 또 빌겠습니까?
              </p>

              <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>
                <button
                  onClick={handleYes}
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
                  예
                </button>
                <button
                  onClick={handleClose}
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
                  아니오
                </button>
              </div>

              <button
                onClick={() => setToast("준비 중이에요")}
                style={{
                  width: "100%",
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
                공유하기
              </button>
            </>
          )}
        </div>
      </div>

      {toast && <Toast message={toast} />}
    </div>
  );
}
