"use client";
import { useState } from "react";
import { useKakaoSdk } from "@/lib/useKakaoSdk";
import { devLog } from "@/lib/devMode";

interface SaveWishButtonProps {
  wishId: number | null;
  ownerToken: string | null;
  style?: React.CSSProperties;
}

export function SaveWishButton({ wishId, ownerToken, style }: SaveWishButtonProps) {
  const kakaoReady = useKakaoSdk();
  const [confirmOpen, setConfirmOpen] = useState(false);

  if (!kakaoReady || !ownerToken || !wishId) return null;

  const siteOrigin = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const wishLink = `${siteOrigin}/?w=${ownerToken}`;
  const cardImageUrl = `${siteOrigin}/api/card?n=${wishId}`;

  const sendToKakao = () => {
    if (!window.Kakao?.Share) return;
    devLog("[SaveWishButton] 내 수염 카톡 저장", { wishLink, cardImageUrl });
    window.Kakao.Share.sendDefault({
      objectType: "feed",
      content: {
        title: "내 산타 수염 보관함 🎅",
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

  return (
    <>
      <button
        onClick={() => setConfirmOpen(true)}
        style={{
          width: "100%",
          padding: "13px 0",
          borderRadius: 20,
          border: "none",
          background: "#FEE500",
          color: "#3A1D1D",
          fontSize: 14,
          fontWeight: 700,
          fontFamily: "var(--font-geist-sans), sans-serif",
          cursor: "pointer",
          touchAction: "manipulation",
          ...style,
        }}
      >
        내 수염 카톡에 저장
      </button>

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
          {/* 백드롭 */}
          <div
            onClick={() => setConfirmOpen(false)}
            style={{
              position: "absolute",
              inset: 0,
              background: "rgba(0,0,0,0.42)",
            }}
          />

          {/* 카드 */}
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
                fontFamily: "var(--font-letter), 'Gaegu', cursive",
                textAlign: "center",
                whiteSpace: "pre-line",
              }}
            >
              {"답장을 확인할 수 있는 나만의 링크예요.\n공유 창에서 '나와의 채팅'을 선택해주세요.\n친구에게 보내면 친구가 내 답장을 볼 수 있어요."}
            </p>

            <button
              onClick={sendToKakao}
              style={{
                width: "100%",
                padding: "13px 0",
                borderRadius: 20,
                border: "none",
                background: "#FEE500",
                color: "#3A1D1D",
                fontSize: 14,
                fontWeight: 700,
                fontFamily: "var(--font-geist-sans), sans-serif",
                cursor: "pointer",
                touchAction: "manipulation",
                marginBottom: 8,
              }}
            >
              확인하고 보내기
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
                fontFamily: "var(--font-geist-sans), sans-serif",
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
