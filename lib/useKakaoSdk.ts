"use client";
import { useState, useEffect } from "react";

declare global {
  interface Window {
    Kakao?: {
      init: (key: string) => void;
      isInitialized: () => boolean;
      Share: {
        sendDefault: (params: Record<string, unknown>) => void;
        uploadImage: (params: { file: (Blob | File)[] }) => Promise<{ infos: { original: { url: string } } }>;
      };
    };
  }
}

export function useKakaoSdk(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
    if (!key) return;

    if (window.Kakao) {
      if (!window.Kakao.isInitialized()) window.Kakao.init(key);
      setReady(true);
      return;
    }

    const script = document.createElement("script");
    script.src = "https://t1.kakaocdn.net/kakao_js_sdk/2.7.5/kakao.min.js";
    script.crossOrigin = "anonymous";
    script.onload = () => {
      try {
        if (window.Kakao && !window.Kakao.isInitialized()) {
          window.Kakao.init(key);
        }
        setReady(true);
      } catch {}
    };
    script.onerror = () => {};
    document.head.appendChild(script);
  }, []);

  return ready;
}
