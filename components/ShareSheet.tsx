"use client";
import { useState, useEffect, useCallback } from "react";
import { useKakaoSdk } from "@/lib/useKakaoSdk";
import { devLog } from "@/lib/devMode";
import { LETTER_FONT, UI_FONT } from "@/lib/fonts";
import { generateWishCardImage } from "@/lib/generateWishCardImage";

interface ShareSheetProps {
  wishId: number | null;
  wish: string;
  wishType: string | null;
  thickPct: number | null;
  curlPct: number | null;
  strandThickness: number;
  strandCurl: number;
  onClose: () => void;
}

function ShareButton({
  onClick,
  disabled,
  icon,
  label,
  bg,
  color,
}: {
  onClick: () => void;
  disabled?: boolean;
  icon: string;
  label: string;
  bg: string;
  color: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        width: "100%",
        padding: "16px 20px",
        borderRadius: 16,
        border: "none",
        background: bg,
        color,
        fontSize: 15,
        fontFamily: UI_FONT,
        fontWeight: 500,
        cursor: disabled ? "default" : "pointer",
        touchAction: "manipulation",
        opacity: disabled ? 0.4 : 1,
        textAlign: "left",
      }}
    >
      {label}
    </button>
  );
}

export function ShareSheet({
  wishId, wish, wishType, thickPct, curlPct, strandThickness, strandCurl, onClose,
}: ShareSheetProps) {
  const [slideIn, setSlideIn] = useState(false);
  const kakaoReady = useKakaoSdk();
  const [hasNativeShare, setHasNativeShare] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(false);

  const siteOrigin = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

  const shareUrl = wishId ? `${siteOrigin}/?s=${wishId}` : "";
  const cardImageUrl = wishId ? `${siteOrigin}/api/card?n=${wishId}` : "";

  useEffect(() => {
    const t = setTimeout(() => setSlideIn(true), 10);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    setHasNativeShare(typeof navigator !== "undefined" && "share" in navigator);
  }, []);


  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2000);
  }, []);

  const handleClose = useCallback(() => {
    setSlideIn(false);
    setTimeout(onClose, 300);
  }, [onClose]);

  const handleKakao = useCallback(() => {
    if (!window.Kakao?.Share || !wishId) return;
    devLog("[ShareSheet] 카카오 공유", { shareUrl, cardImageUrl });
    window.Kakao.Share.sendDefault({
      objectType: "feed",
      content: {
        title: "산타 수염 뽑는 공범이 필요해",
        description: `나는 산타의 ${wishId.toLocaleString()}번째 수염을 뽑았어. 너는 무슨 수염이야?`,
        imageUrl: cardImageUrl,
        link: { mobileWebUrl: shareUrl, webUrl: shareUrl },
      },
      buttons: [
        {
          title: "나도 뽑으러 가기",
          link: { mobileWebUrl: shareUrl, webUrl: shareUrl },
        },
      ],
    });
  }, [wishId, shareUrl, cardImageUrl]);

  const handleNativeShare = useCallback(async () => {
    if (!wishId) return;
    try {
      await navigator.share({
        title: "산타 수염 뽑기",
        text: `나는 산타의 ${wishId.toLocaleString()}번째 수염을 뽑았어. 너는 무슨 수염이야?`,
        url: shareUrl,
      });
    } catch {}
  }, [wishId, shareUrl]);

  const handleSaveImage = useCallback(async () => {
    if (!wishId || imageLoading) return;
    setImageLoading(true);
    try {
      const blob = await generateWishCardImage({
        wishId,
        wishText: wish,
        wishType,
        thickPct,
        curlPct,
        strandThickness,
        strandCurl,
      });
      const file = new File([blob], "산타수염_소원.png", { type: "image/png" });

      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "산타 수염 뽑기" });
          return;
        } catch (e) {
          const err = e as Error;
          if (err.name === "AbortError" || err.name === "NotAllowedError") return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `산타수염_${wishId}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      showToast("이미지 생성에 실패했어요");
    } finally {
      setImageLoading(false);
    }
  }, [wishId, imageLoading, wish, wishType, thickPct, curlPct, strandThickness, strandCurl, showToast]);

  const handleCopyLink = useCallback(async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("링크가 복사됐어요");
    } catch {
      showToast("링크 복사에 실패했어요");
    }
  }, [shareUrl, showToast]);

  return (
    <>
      {/* 백드롭 */}
      <div
        onClick={handleClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(0,0,0,0.42)",
          zIndex: 800,
          opacity: slideIn ? 1 : 0,
          transition: "opacity 0.3s",
        }}
      />

      {/* 시트 */}
      <div
        style={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          background: "#fdf8ef",
          borderRadius: "20px 20px 0 0",
          padding: "16px 20px 36px",
          zIndex: 801,
          transform: slideIn ? "translateY(0)" : "translateY(100%)",
          transition: "transform 0.3s cubic-bezier(0.32, 0.72, 0, 1)",
          boxShadow: "0 -4px 32px rgba(0,0,0,0.14)",
        }}
      >
        {/* 핸들 */}
        <div
          style={{
            width: 40, height: 4,
            borderRadius: 2,
            background: "rgba(165,140,100,0.3)",
            margin: "0 auto 20px",
          }}
        />

        <p
          style={{
            fontSize: 14,
            color: "#7a5c3f",
            fontFamily: LETTER_FONT,
            textAlign: "center",
            margin: "0 0 16px",
          }}
        >
          {wishId
            ? `친구한테도 산타가 되어달라고 하기`
            : "수염 공범 만들기"}
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {kakaoReady && (
            <ShareButton
              onClick={handleKakao}
              icon="💛"
              label="카카오톡으로 공유하기"
              bg="#FEE500"
              color="#3A1D1D"
            />
          )}

          {hasNativeShare && (
            <ShareButton
              onClick={handleNativeShare}
              icon="📤"
              label="다른 앱으로 공유"
              bg="rgba(165,140,100,0.12)"
              color="#5a3e2b"
            />
          )}

          <ShareButton
            onClick={handleSaveImage}
            disabled={!wishId || imageLoading}
            icon="🖼️"
            label={imageLoading ? "이미지 생성 중..." : "이미지 저장"}
            bg="rgba(165,140,100,0.12)"
            color="#5a3e2b"
          />

          <ShareButton
            onClick={handleCopyLink}
            disabled={!wishId}
            icon="🔗"
            label="링크 복사"
            bg="rgba(165,140,100,0.12)"
            color="#5a3e2b"
          />
        </div>
      </div>

      {/* 토스트 */}
      {toast && (
        <div
          style={{
            position: "fixed",
            bottom: "14%",
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(45,26,14,0.82)",
            color: "#fff",
            padding: "10px 24px",
            borderRadius: 22,
            fontSize: 14,
            whiteSpace: "nowrap",
            zIndex: 900,
            pointerEvents: "none",
            fontFamily: UI_FONT,
          }}
        >
          {toast}
        </div>
      )}
    </>
  );
}
