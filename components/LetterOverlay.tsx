"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { useGameStore } from "@/stores/gameStore";
import { getDeviceId, saveMyWish, saveMyWishMapping } from "@/lib/deviceId";
import { devHeaders, devLog, timing } from "@/lib/devMode";
import { OverlayDebugLabel } from "./OverlayDebugLabel";
import { retryFetch } from "@/lib/networkUtils";
import { unlockAudio } from "@/lib/murmurAudio";
import { playTick } from "@/lib/sfxAudio";
import { startBgMusic, isBgMusicStarted } from "@/lib/bgMusic";
import { LETTER_FONT, UI_FONT } from "@/lib/fonts";
import { useFontReady } from "@/lib/useFontReady";

type AnimState = "entering" | "floating" | "shaking" | "sending" | "gone";

// ── 편지지 가로 줄 ─────────────────────────────────────────────────────────────
export function PaperLines({ lineHeight }: { lineHeight: number }) {
  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: "inherit",
        overflow: "hidden",
        pointerEvents: "none",
        backgroundImage: `repeating-linear-gradient(
          transparent,
          transparent ${lineHeight - 1}px,
          rgba(165,140,100,0.18) ${lineHeight - 1}px,
          rgba(165,140,100,0.18) ${lineHeight}px
        )`,
        backgroundPosition: `0 ${lineHeight * 2}px`,
      }}
    />
  );
}

// ── 입장 편지 내용 ────────────────────────────────────────────────────────────
function IntroContent() {
  const shareFrom = useGameStore((s) => s.shareFrom);

  return (
    <div style={{ textAlign: "center", padding: "4px 0 8px" }}>
      {shareFrom && (
        <p
          style={{
            fontSize: 13,
            color: "#a08060",
            margin: "0 0 12px",
            fontFamily: UI_FONT,
          }}
        >
          친구가 산타의 {shareFrom.toLocaleString()}번째 수염을 뽑았어요
        </p>
      )}
      <p
        style={{
          fontSize: 22,
          lineHeight: 1.75,
          color: "#3d2b1f",
          margin: "0 0 20px",
          whiteSpace: "pre-line",
          fontFamily: "inherit",
        }}
      >
        {"올해 산타는\n수염이 뽑히면\n소원을 들어줍니다."}
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/intro-doodle.png"
        alt=""
        draggable={false}
        style={{ width: "100%", height: "auto", display: "block", opacity: 0.82, marginTop: 8, pointerEvents: "none" }}
        onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
      />
      <p style={{ fontSize: 11, color: "#b09070", marginTop: 18, fontFamily: "inherit" }}>
        탭하면 넘어가요
      </p>
    </div>
  );
}

// ── 소원 쓰기 내용 ────────────────────────────────────────────────────────────
function WritingContent({
  text,
  onChange,
  onSend,
  apiPending,
  onInputFocus,
  onInputBlur,
}: {
  text: string;
  onChange: (v: string) => void;
  onSend: () => void;
  apiPending: boolean;
  onInputFocus?: () => void;
  onInputBlur?: () => void;
}) {
  const wishApiError    = useGameStore((s) => s.wishApiError);
  const wishAbusive     = useGameStore((s) => s.wishAbusive);
  const wishDailyLimit  = useGameStore((s) => s.wishDailyLimit);
  const clearApiError   = useGameStore((s) => s.clearApiError);
  const clearWishAbusive = useGameStore((s) => s.clearWishAbusive);

  const MAX = 100;
  const remaining = MAX - text.length;
  const empty = !text.trim();
  const disabled = empty || apiPending;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
      <p
        style={{
          fontSize: 17,
          color: "#3d2b1f",
          margin: "0 0 16px",
          lineHeight: 1.6,
          fontFamily: "inherit",
          textAlign: "center",
        }}
      >
        산타의 수염과 맞바꿀<br />소원을 적어주세요
      </p>

      {wishAbusive && (
        <p style={{
          fontSize: 12,
          color: "#c0392b",
          margin: "0 0 10px",
          textAlign: "center",
          fontFamily: "inherit",
        }}>
          산타가 받을 수 없는 소원이에요. 다른 소원을 적어주세요.
        </p>
      )}
      {wishDailyLimit && !wishAbusive && (
        <p style={{
          fontSize: 12,
          color: "#c0392b",
          margin: "0 0 10px",
          textAlign: "center",
          fontFamily: "inherit",
        }}>
          오늘은 산타 수염이 너무 아파요. 내일 다시 와주세요.
        </p>
      )}
      {wishApiError && !wishAbusive && !wishDailyLimit && (
        <p style={{
          fontSize: 12,
          color: "#c0392b",
          margin: "0 0 10px",
          textAlign: "center",
          fontFamily: "inherit",
        }}>
          산타가 잠깐 자리를 비웠어요. 다시 보내주세요.
        </p>
      )}

      {/* 편지지 위에 바로 쓰는 느낌 */}
      <input
        type="text"
        value={text}
        onChange={(e) => {
          if (wishApiError) clearApiError();
          if (wishAbusive) clearWishAbusive();
          onChange(e.target.value.slice(0, MAX));
        }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (!disabled) onSend(); } }}
        onFocus={onInputFocus}
        onBlur={onInputBlur}
        placeholder="소원을 적어주세요"
        style={{
          display: "block",
          width: "100%",
          border: "none",
          borderBottom: "1.5px solid rgba(165,140,100,0.35)",
          background: "transparent",
          outline: "none",
          fontSize: 18,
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
          marginTop: 14,
        }}
      >
        <span
          style={{
            fontSize: 12,
            color: remaining <= 10 ? "#c0392b" : "#b09070",
            fontFamily: UI_FONT,
          }}
        >
          {remaining}자 남음
        </span>
        <button
          onPointerDown={() => playTick()}
          onClick={onSend}
          disabled={disabled}
          style={{
            padding: "9px 22px",
            borderRadius: 20,
            border: "none",
            background: disabled ? "rgba(0,0,0,0.08)" : "#c0392b",
            color: disabled ? "#bbb" : "white",
            fontSize: 14,
            fontFamily: UI_FONT,
            fontWeight: 700,
            cursor: disabled ? "default" : "pointer",
            transition: "background 0.2s",
            touchAction: "manipulation",
          }}
        >
          보내기
        </button>
      </div>
    </div>
  );
}

// ── 메인 편지 오버레이 ────────────────────────────────────────────────────────
export function LetterOverlay() {
  const fontReady       = useFontReady();
  const phase           = useGameStore((s) => s.phase);
  const shakeCount      = useGameStore((s) => s.shakeCount);
  const advanceToWriting = useGameStore((s) => s.advanceToWriting);
  const submitWish      = useGameStore((s) => s.submitWish);

  const [animState, setAnimState]       = useState<AnimState>("entering");
  const [inputFocused, setInputFocused] = useState(false);
  const [showContent, setShowContent]   = useState<"intro" | "writing">(
    () => useGameStore.getState().phase === "writing" ? "writing" : "intro"
  );
  const [contentVisible, setContentVisible] = useState(true);
  // API 실패 후 리마운트 시 이전에 입력한 소원 텍스트 복원
  const [text, setText] = useState(() => {
    const { wishApiError, wish } = useGameStore.getState();
    return wishApiError ? wish : "";
  });
  const [apiPending, setApiPending] = useState(false);

  const shakeTimerRef      = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 이 LetterOverlay 인스턴스에서 사용자가 직접 시작한 pointerdown이 있었는지 추적.
  // ghost click / click teleportation이 "보내기"를 누르는 버그를 방지.
  const hasPointerDownRef  = useRef(false);

  // 마운트 직후 fade-in 시작
  useEffect(() => {
    const t = setTimeout(() => setAnimState("floating"), 60);
    return () => clearTimeout(t);
  }, []);


  // intro → writing: 편지 내용 크로스페이드
  useEffect(() => {
    if (phase !== "writing" || showContent === "writing") return;
    setContentVisible(false);
    const t = setTimeout(() => {
      setShowContent("writing");
      setContentVisible(true);
    }, 240);
    return () => clearTimeout(t);
  }, [phase, showContent]);

  // sent: 보내기 애니메이션 시작
  useEffect(() => {
    if (phase !== "sent") return;
    setAnimState("sending");
    const t = setTimeout(() => setAnimState("gone"), 750);
    return () => clearTimeout(t);
  }, [phase]);

  // 예상치 않은 페이즈로 전환 시 편지 처리
  useEffect(() => {
    if (phase === "intro" || phase === "writing" || phase === "sent") return;
    // floor 이후(WishReadOverlay 등이 뜰 수 있는 구간): 즉시 언마운트 — 겹침 방지
    // phase 전환마다 750ms 타이머가 리셋되면 reading 중에도 카드가 DOM에 남아 삐져나옴
    if (
      phase === "floor"   || phase === "reading"      || phase === "replying" ||
      phase === "sending_reply" || phase === "replied" || phase === "finish"  ||
      phase === "revisit" || phase === "dismissing"   || phase === "crisis"
    ) {
      setAnimState("gone");
      return;
    }
    // pulled, receipt: letterSend 애니메이션 유지
    setAnimState((s) => (s === "gone" ? "gone" : "sending"));
    const t = setTimeout(() => setAnimState("gone"), 750);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // 외부 shake 트리거 (수염 먼저 터치)
  const applyShake = useCallback(() => {
    if (shakeTimerRef.current) clearTimeout(shakeTimerRef.current);
    setAnimState("shaking");
    shakeTimerRef.current = setTimeout(() => setAnimState("floating"), 500);
  }, []);

  useEffect(() => {
    if (shakeCount === 0) return;
    applyShake();
  }, [shakeCount, applyShake]);

  useEffect(() => {
    devLog(`[오버레이] LetterOverlay mount, phase=${useGameStore.getState().phase}`);
    return () => devLog(`[오버레이] LetterOverlay unmount, phase=${useGameStore.getState().phase}`);
  }, []);

  const handleSend = async () => {
    devLog(`[보내기] 호출 — text="${text.slice(0, 20)}${text.length > 20 ? "…" : ""}", empty=${!text.trim()}, apiPending=${apiPending}, hasPointerDown=${hasPointerDownRef.current}`);
    if (!hasPointerDownRef.current) {
      devLog("[보내기] 차단 — 이 편지에서 시작된 pointerdown 없음 (고스트 클릭 차단)");
      return;
    }
    if (!text.trim() || apiPending) return;
    setApiPending(true);

    timing.reset("보내기 누름");

    const wishText = text.trim();
    submitWish(wishText); // 애니메이션 즉시 시작, 서버 응답 기다리는 동안 병렬 진행

    const deviceId = getDeviceId();
    try {
      timing.mark("/api/wishes 요청 시작");
      const res = await retryFetch("/api/wishes", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...devHeaders() },
        body: JSON.stringify({ text: wishText, device_id: deviceId }),
      });

      timing.mark("API 응답 도착 (AI 분석 포함)");
      const data = await res.json() as {
        safety?: string;
        error?: string;
        id?: number; owner_token?: string;
        thickness?: number; curl?: number;
        thickPct?: number; curlPct?: number;
        wish_type?: string;
      };

      if (res.status === 422 && data.error === 'abusive') {
        useGameStore.getState().setWishAbusive();
        return;
      }
      if (res.status === 429 && data.error === 'daily_limit') {
        useGameStore.getState().setWishDailyLimit();
        return;
      }
      if (!res.ok) throw new Error(res.status.toString());

      if (data.safety === 'crisis') {
        useGameStore.getState().triggerCrisis();
        return;
      }

      useGameStore.getState().setWishResult(
        data.id!, data.owner_token!, data.thickness!, data.curl!,
        data.thickPct!, data.curlPct!, data.wish_type ?? "평범하지만 소중한 수염"
      );
      saveMyWish(data.owner_token!);
      saveMyWishMapping(data.id!, data.owner_token!);
    } catch {
      useGameStore.getState().revertToWriting();
    } finally {
      setApiPending(false);
    }
  };

  if (animState === "gone") return null;
  if (!fontReady) return null;

  const getAnimation = (): string => {
    if (animState === "sending")  return "letterSend 0.75s ease-in forwards";
    if (animState === "shaking")  return "letterShake 0.45s ease";
    if (animState === "floating" && inputFocused) return "none";
    if (animState === "floating") return "letterFloat 3.4s ease-in-out infinite";
    return "none";
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0, left: 0, right: 0,
        height: "100dvh",
        overflowY: "auto",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        paddingTop: 16,
        // 키보드 올라올 때 편지가 화면 위쪽으로 자연스럽게 이동
        paddingBottom: phase === "writing" ? "40dvh" : 16,
        transition: "padding-bottom 0.3s ease",
        zIndex: 400,
        pointerEvents: phase === "intro" ? "auto" : "none",
        cursor: phase === "intro" ? "pointer" : "default",
      }}
      onPointerDown={phase === "intro" ? () => playTick() : undefined}
      onClick={phase === "intro" ? () => {
        unlockAudio();
        if (!isBgMusicStarted()) setTimeout(() => startBgMusic(2000), 50);
        advanceToWriting();
      } : undefined}
    >
      {/* 편지지 카드 */}
      <div
        style={{
          position: "relative",
          width: "min(88vw, 360px)",
          backgroundColor: "#fdf8ef",
          borderRadius: 12,
          boxShadow:
            "0 10px 40px rgba(0,0,0,0.11), 0 2px 8px rgba(0,0,0,0.07), 0 0 0 1px rgba(180,150,100,0.08)",
          padding: "30px 26px 26px",
          pointerEvents: "auto",
          animation: getAnimation(),
          opacity: animState === "entering" ? 0 : 1,
          transition: animState === "entering"
            ? "opacity 0.5s"
            : (inputFocused ? "transform 0.3s ease" : undefined),
          ...(inputFocused && animState === "floating"
            ? { transform: "translateY(0) rotate(-0.3deg)" }
            : {}),
          fontFamily: LETTER_FONT,
        }}
        onPointerDown={() => { hasPointerDownRef.current = true; }}
        onClick={phase === "intro" ? () => advanceToWriting() : (e) => e.stopPropagation()}
      >
        <PaperLines lineHeight={32} />
        <OverlayDebugLabel name="LetterOverlay" phase={phase} />

        {/* 콘텐츠 크로스페이드 */}
        <div
          style={{
            position: "relative",
            zIndex: 1,
            transition: "opacity 0.22s",
            opacity: contentVisible ? 1 : 0,
          }}
        >
          {showContent === "intro" ? (
            <IntroContent />
          ) : (
            <WritingContent
              text={text}
              onChange={setText}
              onSend={handleSend}
              apiPending={apiPending}
              onInputFocus={() => setInputFocused(true)}
              onInputBlur={() => setInputFocused(false)}
            />
          )}
        </div>
      </div>
    </div>
  );
}
