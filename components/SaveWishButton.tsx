"use client";
import { useState } from "react";
import { useKakaoSdk } from "@/lib/useKakaoSdk";
import { devLog } from "@/lib/devMode";
import { UI_FONT, LETTER_FONT } from "@/lib/fonts";

interface SaveWishButtonProps {
  wishId: number | null;
  ownerToken: string | null;
  style?: React.CSSProperties;
}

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
        zIndex: 900,
        pointerEvents: "none",
        fontFamily: UI_FONT,
      }}
    >
      {message}
    </div>
  );
}

export function SaveWishButton({ wishId, ownerToken, style }: SaveWishButtonProps) {
  const kakaoReady = useKakaoSdk();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [copied, setCopied]           = useState(false);

  if (!ownerToken || !wishId) return null;

  const siteOrigin = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const wishLink    = `${siteOrigin}/?w=${ownerToken}`;
  const cardImageUrl = `${siteOrigin}/api/card?n=${wishId}`;

  const sendToKakao = () => {
    if (!window.Kakao?.Share) return;
    devLog("[SaveWishButton] 내 수염 카톡 저장", { wishLink, cardImageUrl });
    window.Kakao.Share.sendDefault({
      objectType: "feed",
      content: {
        title: "내 산타 수염 보관함",
        description: `수염 No.${wishId}에 답장이 왔는지 여기서 확인하세요`,
        imageUrl: cardImageUrl,
        link: { mobileWebUrl: wishLink, webUrl: wishLink },
      },
      buttons: [
        {
          title: "내 수염 보러 가기",
          link: { mobileWebUrl: wishLink, webUrl: wishLink },
        },
      ],
    });
    setConfirmOpen(false);
  };

  const handleMainClick = async () => {
    if (kakaoReady) {
      setConfirmOpen(true);
      return;
    }
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          url: wishLink,
          title: "산타 수염 뽑기",
          text: `수염 No.${wishId}에 답장이 왔는지 확인하세요`,
        });
      } catch {}
      return;
    }
    try {
      await navigator.clipboard.writeText(wishLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {}
  };

  return (
    <>
      <button
        onClick={handleMainClick}
        style={{
          width: "100%",
          padding: "14px 0",
          borderRadius: 24,
          border: "none",
          background: "#c0392b",
          color: "#fff",
          fontSize: 16,
          fontWeight: 700,
          fontFamily: UI_FONT,
          cursor: "pointer",
          touchAction: "manipulation",
          boxShadow: "0 4px 14px rgba(192,57,43,0.28)",
          ...style,
        }}
      >
        답장 알림받기
      </button>

      {copied && <Toast message="링크가 복사됐어요" />}

      {confirmOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 850,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
        >
          <div
            onClick={() => setConfirmOpen(false)}
            style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.42)" }}
          />
          <div
            style={{
              position: "relative",
              background: "#fdf8ef",
              borderRadius: 20,
              padding: "24px 24px 20px",
              width: "min(88vw, 340px)",
              boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
              zIndex: 1,
            }}
          >
            <p
              style={{
                fontSize: 14,
                color: "#5a3e2b",
                lineHeight: 1.75,
                margin: "0 0 20px",
                fontFamily: LETTER_FONT,
                textAlign: "center",
                whiteSpace: "pre-line",
              }}
            >
              {"나에게 보내면 답장을 확인할 수 있어요!"}
            </p>
            <button
              onClick={sendToKakao}
              style={{
                width: "100%",
                padding: "13px 0",
                borderRadius: 20,
                border: "none",
                background: "#c0392b",
                color: "#fff",
                fontSize: 14,
                fontWeight: 700,
                fontFamily: UI_FONT,
                cursor: "pointer",
                touchAction: "manipulation",
                marginBottom: 8,
              }}
            >
              카카오로 보내기
            </button>
            <button
              onClick={() => setConfirmOpen(false)}
              style={{
                width: "100%",
                padding: "11px 0",
                borderRadius: 20,
                border: "1.5px solid rgba(165,140,100,0.4)",
                background: "transparent",
                color: "#7a5c3f",
                fontSize: 14,
                fontFamily: UI_FONT,
                cursor: "pointer",
                touchAction: "manipulation",
              }}
            >
              취소
            </button>
          </div>
        </div>
      )}
    </>
  );
}
