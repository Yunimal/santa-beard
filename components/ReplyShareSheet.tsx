"use client";
import { useState, useEffect, useCallback } from "react";
import { useKakaoSdk } from "@/lib/useKakaoSdk";
import { UI_FONT } from "@/lib/fonts";

interface Props {
  imageBlob: Blob;
  onClose: () => void;
}

const SHARE_TEXT = "2026년 산타는 수염이 뽑히면 소원을 들어줘요 🎅";

export function ReplyShareSheet({ imageBlob, onClose }: Props) {
  const [slideIn, setSlideIn] = useState(false);
  const kakaoReady = useKakaoSdk();
  const [canFileShare, setCanFileShare] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const siteOrigin = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

  useEffect(() => {
    const t = setTimeout(() => setSlideIn(true), 10);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("canShare" in navigator)) return;
    const f = new File([], "t.png", { type: "image/png" });
    setCanFileShare(!!navigator.canShare({ files: [f] }));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2000);
    return () => clearTimeout(t);
  }, [toast]);

  const handleClose = useCallback(() => {
    setSlideIn(false);
    setTimeout(onClose, 300);
  }, [onClose]);

  const handleKakao = useCallback(async () => {
    if (!window.Kakao?.Share || uploading) return;
    setUploading(true);
    try {
      const res = await window.Kakao.Share.uploadImage({ file: [imageBlob] });
      const imageUrl = res.infos.original.url;
      window.Kakao.Share.sendDefault({
        objectType: "feed",
        content: {
          title: SHARE_TEXT,
          description: "모르는 누군가가 보내준 답장이 도착했어요",
          imageUrl,
          link: { mobileWebUrl: siteOrigin, webUrl: siteOrigin },
        },
        buttons: [{ title: "나도 뽑으러 가기", link: { mobileWebUrl: siteOrigin, webUrl: siteOrigin } }],
      });
    } catch {
      setToast("카카오 공유에 실패했어요");
    } finally {
      setUploading(false);
    }
  }, [imageBlob, siteOrigin, uploading]);

  const handleNativeShare = useCallback(async () => {
    const file = new File([imageBlob], "santa-reply.png", { type: "image/png" });
    try {
      await navigator.share({ title: "산타 수염 뽑기", text: SHARE_TEXT, files: [file] });
    } catch {}
  }, [imageBlob]);

  const btnBase: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 14,
    width: "100%",
    padding: "16px 20px",
    borderRadius: 16,
    border: "none",
    fontSize: 15,
    fontFamily: UI_FONT,
    fontWeight: 500,
    cursor: "pointer",
    touchAction: "manipulation",
    textAlign: "left",
  };

  return (
    <>
      <div
        onClick={handleClose}
        style={{
          position: "fixed", inset: 0,
          background: "rgba(0,0,0,0.42)",
          zIndex: 800,
          opacity: slideIn ? 1 : 0,
          transition: "opacity 0.3s",
        }}
      />
      <div
        style={{
          position: "fixed", bottom: 0, left: 0, right: 0,
          background: "#fdf8ef",
          borderRadius: "20px 20px 0 0",
          padding: "16px 20px 36px",
          zIndex: 801,
          transform: slideIn ? "translateY(0)" : "translateY(100%)",
          transition: "transform 0.3s cubic-bezier(0.32,0.72,0,1)",
          boxShadow: "0 -4px 32px rgba(0,0,0,0.14)",
        }}
      >
        <div style={{ width: 40, height: 4, borderRadius: 2, background: "rgba(165,140,100,0.3)", margin: "0 auto 20px" }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {kakaoReady && (
            <button
              onClick={handleKakao}
              disabled={uploading}
              style={{ ...btnBase, background: "#FEE500", color: "#3A1D1D", opacity: uploading ? 0.6 : 1 }}
            >
              <span style={{ fontSize: 22, lineHeight: 1 }}>💛</span>
              {uploading ? "업로드 중..." : "카카오톡으로 보내기"}
            </button>
          )}
          {canFileShare && (
            <button
              onClick={handleNativeShare}
              style={{ ...btnBase, background: "rgba(165,140,100,0.12)", color: "#5a3e2b" }}
            >
              <span style={{ fontSize: 22, lineHeight: 1 }}>📤</span>
              다른 앱으로 공유
            </button>
          )}
        </div>
      </div>
      {toast && (
        <div
          style={{
            position: "fixed", bottom: "14%", left: "50%", transform: "translateX(-50%)",
            background: "rgba(45,26,14,0.82)", color: "#fff",
            padding: "10px 24px", borderRadius: 22, fontSize: 14,
            whiteSpace: "nowrap", zIndex: 900, pointerEvents: "none",
            fontFamily: UI_FONT,
          }}
        >
          {toast}
        </div>
      )}
    </>
  );
}
