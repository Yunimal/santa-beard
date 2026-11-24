"use client";
import { useState, useEffect } from "react";
import { useGameStore } from "@/stores/gameStore";
import { getDeviceId, markReplyRead } from "@/lib/deviceId";
import { PaperLines } from "./LetterOverlay";
import { SaveWishButton } from "./SaveWishButton";
import { ReplyShareSheet } from "./ReplyShareSheet";
import { playTick } from "@/lib/sfxAudio";
import { getOwnerTokenForWish } from "@/lib/deviceId";
import { useKakaoSdk } from "@/lib/useKakaoSdk";
import { generateLetterImage } from "@/lib/generateLetterImage";
import { UI_FONT } from "@/lib/fonts";

function canShareFile(blob: Blob): boolean {
  if (typeof navigator === "undefined" || typeof navigator.canShare !== "function") return false;
  try {
    return navigator.canShare({ files: [new File([blob], "t.png", { type: "image/png" })] });
  } catch {
    return false;
  }
}

type ReplyReportFlow = null | "selecting" | "submitting";

const REPORT_REASONS = [
  { value: "abusive",       label: "욕설·불쾌한 내용" },
  { value: "personal_info", label: "개인정보 노출" },
  { value: "etc",           label: "기타" },
] as const;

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

  const kakaoReady = useKakaoSdk();
  const [canFileShare, setCanFileShare] = useState(false);

  const [page, setPage]           = useState(0);
  const [doneReading, setDoneReading] = useState(false);
  const [toast, setToast]         = useState<string | null>(null);
  const [visible, setVisible]     = useState(false);

  const [imageLoading, setImageLoading] = useState(false);
  const [shareBlob, setShareBlob] = useState<Blob | null>(null);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);

  const [reportedReplyIds, setReportedReplyIds] = useState<number[]>([]);
  const [replyReportFlow, setReplyReportFlow] = useState<ReplyReportFlow>(null);
  const [selectedReportReason, setSelectedReportReason] = useState("");

  useEffect(() => {
    if (typeof navigator === "undefined" || !("canShare" in navigator)) return;
    const f = new File([], "t.png", { type: "image/png" });
    setCanFileShare(!!navigator.canShare({ files: [f] }));
  }, []);

  useEffect(() => {
    if (!readingMyWish) {
      setVisible(false);
      return;
    }
    setPage(0);
    setDoneReading(false);
    setShareBlob(null);
    setShareSheetOpen(false);
    setReportedReplyIds([]);
    setReplyReportFlow(null);
    setSelectedReportReason("");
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

  const visibleReplies = replies.filter((r) => !reportedReplyIds.includes(r.id));
  const currentReply = visibleReplies[page];
  const isLastPage = page >= visibleReplies.length - 1;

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

  const getImageBlob = async (): Promise<Blob | null> => {
    if (!readingMyWish || !currentReply) return null;
    setImageLoading(true);
    try {
      return await generateLetterImage({ wishText: readingMyWish.text, replyText: currentReply.text });
    } catch {
      setToast("이미지 생성에 실패했어요");
      return null;
    } finally {
      setImageLoading(false);
    }
  };

  const downloadBlob = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "santa-reply.png";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveImage = async () => {
    const blob = await getImageBlob();
    if (!blob) return;
    if (canShareFile(blob)) {
      try {
        await navigator.share({
          title: "산타 수염 뽑기",
          files: [new File([blob], "santa-reply.png", { type: "image/png" })],
        });
        return;
      } catch {
        // user cancelled → fall through to download
      }
    }
    downloadBlob(blob);
  };

  const handleShare = async () => {
    const blob = await getImageBlob();
    if (!blob) return;
    if (kakaoReady || canFileShare) {
      setShareBlob(blob);
      setShareSheetOpen(true);
      return;
    }
    downloadBlob(blob);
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

  const handleReportReply = async (reason: string) => {
    if (!currentReply) return;
    setReplyReportFlow("submitting");

    try {
      await fetch("/api/reports", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({
          device_id:   getDeviceId(),
          target_type: "reply",
          target_id:   currentReply.id,
          reason,
        }),
      });
    } catch {}

    const newReportedIds = [...reportedReplyIds, currentReply.id];
    const newVisible = replies.filter((r) => !newReportedIds.includes(r.id));

    setReportedReplyIds(newReportedIds);
    setReplyReportFlow(null);
    setSelectedReportReason("");

    if (newVisible.length === 0) {
      setDoneReading(true);
    } else if (page >= newVisible.length) {
      setPage(newVisible.length - 1);
    }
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
                {currentReply?.text}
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
                수염 No.{currentReply?.from_wish_id}의 주인으로부터
              </p>

              {/* 신고 이유 선택 */}
              {(replyReportFlow === "selecting" || replyReportFlow === "submitting") && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
                    {REPORT_REASONS.map((r) => (
                      <button
                        key={r.value}
                        onClick={() => setSelectedReportReason(r.value)}
                        disabled={replyReportFlow === "submitting"}
                        style={{
                          padding: "9px 14px",
                          borderRadius: 10,
                          border: selectedReportReason === r.value
                            ? "1.5px solid rgba(165,140,100,0.7)"
                            : "1.5px solid rgba(165,140,100,0.25)",
                          background: selectedReportReason === r.value
                            ? "rgba(165,140,100,0.1)"
                            : "transparent",
                          color: "#5a3e2b",
                          fontSize: 13,
                          fontFamily: "var(--font-geist-sans), sans-serif",
                          cursor: replyReportFlow === "submitting" ? "default" : "pointer",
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
                      onClick={() => handleReportReply(selectedReportReason)}
                      disabled={!selectedReportReason || replyReportFlow === "submitting"}
                      style={{
                        flex: 1,
                        padding: "9px 0",
                        borderRadius: 20,
                        border: "none",
                        background: (!selectedReportReason || replyReportFlow === "submitting")
                          ? "rgba(0,0,0,0.08)"
                          : "#c0392b",
                        color: (!selectedReportReason || replyReportFlow === "submitting") ? "#bbb" : "white",
                        fontSize: 13,
                        fontWeight: 700,
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        cursor: (!selectedReportReason || replyReportFlow === "submitting") ? "default" : "pointer",
                        touchAction: "manipulation",
                      }}
                    >
                      {replyReportFlow === "submitting" ? "신고 중..." : "신고하기"}
                    </button>
                    <button
                      onClick={() => { setReplyReportFlow(null); setSelectedReportReason(""); }}
                      disabled={replyReportFlow === "submitting"}
                      style={{
                        flex: 1,
                        padding: "9px 0",
                        borderRadius: 20,
                        border: "1.5px solid rgba(165,140,100,0.4)",
                        background: "transparent",
                        color: "#7a5c3f",
                        fontSize: 13,
                        fontFamily: "var(--font-geist-sans), sans-serif",
                        cursor: replyReportFlow === "submitting" ? "default" : "pointer",
                        touchAction: "manipulation",
                      }}
                    >
                      취소
                    </button>
                  </div>
                </div>
              )}

              {/* 페이지 + 다음 버튼 + 신고 */}
              {replyReportFlow === null && (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span
                      style={{
                        fontSize: 12,
                        color: "#b09070",
                        fontFamily: "var(--font-geist-sans), sans-serif",
                      }}
                    >
                      {page + 1} / {visibleReplies.length}
                    </span>
                    <button
                      onPointerDown={() => playTick()}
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
                  <div style={{ textAlign: "center", marginTop: 8 }}>
                    <button
                      onClick={() => setReplyReportFlow("selecting")}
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

              <SaveWishButton
                wishId={readingMyWish.id}
                ownerToken={getOwnerTokenForWish(readingMyWish.id)}
                style={{ marginBottom: 0 }}
              />
              <button
                onPointerDown={() => playTick()}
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
                  fontSize: 22,
                  fontWeight: 700,
                  color: "#5a3e2b",
                  textAlign: "center",
                  lineHeight: 1.5,
                  margin: "0 0 24px",
                  fontFamily: "inherit",
                }}
              >
                소원을 또 빌겠습니까?
              </p>

              <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
                <button
                  onPointerDown={() => playTick()}
                  onClick={handleYes}
                  style={{
                    flex: 1,
                    padding: "12px 0",
                    borderRadius: 20,
                    border: "none",
                    background: "#c0392b",
                    color: "white",
                    fontSize: 16,
                    fontWeight: 700,
                    fontFamily: "var(--font-geist-sans), sans-serif",
                    cursor: "pointer",
                    touchAction: "manipulation",
                  }}
                >
                  예
                </button>
                <button
                  onPointerDown={() => playTick()}
                  onClick={handleClose}
                  style={{
                    flex: 1,
                    padding: "12px 0",
                    borderRadius: 20,
                    border: "1.5px solid rgba(165,140,100,0.4)",
                    background: "transparent",
                    color: "#7a5c3f",
                    fontSize: 16,
                    fontFamily: "var(--font-geist-sans), sans-serif",
                    cursor: "pointer",
                    touchAction: "manipulation",
                  }}
                >
                  아니오
                </button>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  onPointerDown={() => playTick()}
                  onClick={handleSaveImage}
                  disabled={imageLoading}
                  style={{
                    flex: 1,
                    padding: "7px 0",
                    borderRadius: 16,
                    border: "1px solid rgba(165,140,100,0.35)",
                    background: "rgba(255,255,255,0.25)",
                    color: "#7a5c3f",
                    fontSize: 12,
                    fontFamily: UI_FONT,
                    cursor: imageLoading ? "default" : "pointer",
                    touchAction: "manipulation",
                    opacity: imageLoading ? 0.5 : 1,
                  }}
                >
                  {imageLoading ? "생성 중..." : "편지 사진 저장"}
                </button>
                <button
                  onPointerDown={() => playTick()}
                  onClick={handleShare}
                  disabled={imageLoading}
                  style={{
                    flex: 1,
                    padding: "7px 0",
                    borderRadius: 16,
                    border: "1px solid rgba(165,140,100,0.35)",
                    background: "rgba(255,255,255,0.25)",
                    color: "#7a5c3f",
                    fontSize: 12,
                    fontFamily: UI_FONT,
                    cursor: imageLoading ? "default" : "pointer",
                    touchAction: "manipulation",
                    opacity: imageLoading ? 0.5 : 1,
                  }}
                >
                  공유하기
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {toast && <Toast message={toast} />}
      {shareSheetOpen && shareBlob && (
        <ReplyShareSheet
          imageBlob={shareBlob}
          onClose={() => { setShareSheetOpen(false); setShareBlob(null); }}
        />
      )}
    </div>
  );
}
