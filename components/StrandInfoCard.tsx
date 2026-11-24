"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { useGameStore } from "@/stores/gameStore";
import { devLog, timing } from "@/lib/devMode";
import { OverlayDebugLabel } from "./OverlayDebugLabel";
import { LETTER_FONT, UI_FONT } from "@/lib/fonts";
import { playReceipt, playTick } from "@/lib/sfxAudio";

const CARD_BG = "#fdf8ef";

// 톱니 모양 가장자리 SVG
function ZigzagEdge({ flip = false }: { flip?: boolean }) {
  const toothW = 12;
  const toothH = 8;
  const count = 32; // 32 × 12 = 384px > 카드 최대폭 360px
  const W = count * toothW;

  if (!flip) {
    // 위쪽 톱니: 삼각형이 위를 향함
    let d = `M0,${toothH}`;
    for (let i = 0; i < count; i++) {
      d += ` L${toothW * i + toothW / 2},0 L${toothW * (i + 1)},${toothH}`;
    }
    d += " Z";
    return (
      <svg
        width="100%"
        height={toothH}
        viewBox={`0 0 ${W} ${toothH}`}
        style={{ display: "block" }}
        preserveAspectRatio="none"
      >
        <path d={d} fill={CARD_BG} />
      </svg>
    );
  } else {
    // 아래쪽 톱니: 삼각형이 아래를 향함
    let d = `M0,0`;
    for (let i = 0; i < count; i++) {
      d += ` L${toothW * i + toothW / 2},${toothH} L${toothW * (i + 1)},0`;
    }
    d += " Z";
    return (
      <svg
        width="100%"
        height={toothH}
        viewBox={`0 0 ${W} ${toothH}`}
        style={{ display: "block" }}
        preserveAspectRatio="none"
      >
        <path d={d} fill={CARD_BG} />
      </svg>
    );
  }
}

// 서버 percentile → 채울 칸 수(1~10)와 라벨 계산
function statInfo(
  serverPct: number | null,
  localVal: number
): { filledCells: number; pctLabel: string } {
  if (serverPct !== null) {
    const isHigh = serverPct <= 50;
    const displayPct = isHigh ? serverPct : 100 - serverPct;
    const pctLabel = isHigh ? `상위 ${displayPct}%` : `하위 ${displayPct}%`;
    const filledCells = Math.max(1, Math.min(10, Math.round((100 - serverPct) / 10)));
    return { filledCells, pctLabel };
  }
  const isHigh = localVal > 0.5;
  const pct = isHigh
    ? Math.max(1, Math.round((1 - localVal) * 100))
    : Math.max(1, Math.round(localVal * 100));
  const pctLabel = isHigh ? `상위 ${pct}%` : `하위 ${pct}%`;
  const filledCells = Math.max(1, Math.min(10, Math.round(localVal * 10)));
  return { filledCells, pctLabel };
}

// 10칸짜리 능력치 막대 한 줄
function StatBar({
  label,
  filledCells,
  pctLabel,
}: {
  label: string;
  filledCells: number;
  pctLabel: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span
        style={{
          fontFamily: UI_FONT,
          fontSize: 14,
          fontWeight: 700,
          color: "#5a3e2b",
          width: 36,
          flexShrink: 0,
        }}
      >
        {label}
      </span>
      <div style={{ flex: 1, display: "flex", gap: 3 }}>
        {Array.from({ length: 10 }, (_, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              height: 10,
              borderRadius: 2,
              background: i < filledCells ? "#5a3e2b" : "rgba(90,62,43,0.15)",
            }}
          />
        ))}
      </div>
      <span
        style={{
          fontFamily: UI_FONT,
          fontSize: 14,
          color: "#7a6a55",
          width: 58,
          flexShrink: 0,
          textAlign: "right",
        }}
      >
        {pctLabel}
      </span>
    </div>
  );
}

function CardContent() {
  const pullNumber      = useGameStore((s) => s.pullNumber);
  const strandThickness = useGameStore((s) => s.strandThickness);
  const strandCurl      = useGameStore((s) => s.strandCurl);
  const wishId          = useGameStore((s) => s.wishId);
  const serverThickPct  = useGameStore((s) => s.thickPct);
  const serverCurlPct   = useGameStore((s) => s.curlPct);
  const wishType        = useGameStore((s) => s.wishType);
  const advanceToFloor  = useGameStore((s) => s.advanceToFloor);

  // API 응답이 이미 도착한 경우 즉시 ready, 아직이면 pending
  const [ready, setReady] = useState(() => wishType !== null);
  // 폰트 준비 여부 (preload 성공 시 즉시 true)
  const [fontReady, setFontReady] = useState(() => {
    if (typeof document === 'undefined' || !document.fonts) return true;
    return document.fonts.check('1em GaeguLetter');
  });
  const [opacity, setOpacity] = useState(0);
  const firedRef = useRef(false);
  const mountRef = useRef(performance.now());
  const dataReadyMsRef = useRef(-1);
  const fontReadyMsRef = useRef(-1);

  useEffect(() => {
    devLog(`[오버레이] StrandInfoCard mount, phase=${useGameStore.getState().phase}`);
    return () => devLog(`[오버레이] StrandInfoCard unmount, phase=${useGameStore.getState().phase}`);
  }, []);

  // 마운트: 타이밍 시작 + 폰트 비동기 로딩 시작
  useEffect(() => {
    devLog("상태: pulled → receipt");
    timing.mark("영수증 자리 도착");

    if (wishType !== null) {
      dataReadyMsRef.current = 0;
      devLog('[영수증] 데이터: 즉시 (+0ms)');
      timing.mark("이름 준비 (즉시)");
    }

    // 이미 로드된 경우 (preload 성공)
    if (typeof document === 'undefined' || !document.fonts) {
      fontReadyMsRef.current = 0;
      return;
    }
    if (document.fonts.check('1em GaeguLetter')) {
      fontReadyMsRef.current = 0;
      devLog('[영수증] 폰트: 이미 준비됨 (+0ms)');
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      if (!cancelled) {
        fontReadyMsRef.current = 3000;
        devLog('[영수증] 폰트: 타임아웃 fallback (+3000ms)');
        setFontReady(true);
      }
    }, 3000);

    document.fonts.load('1em GaeguLetter', '가나다').then(() => {
      if (cancelled) return;
      clearTimeout(timer);
      fontReadyMsRef.current = Math.round(performance.now() - mountRef.current);
      devLog(`[영수증] 폰트 준비: +${fontReadyMsRef.current}ms`);
      setFontReady(true);
    }).catch(() => {
      if (cancelled) return;
      clearTimeout(timer);
      fontReadyMsRef.current = Math.round(performance.now() - mountRef.current);
      setFontReady(true);
    });

    return () => { cancelled = true; clearTimeout(timer); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // wishType 늦게 도착 감지 (pending → ready)
  useEffect(() => {
    if (!ready && wishType !== null) {
      dataReadyMsRef.current = Math.round(performance.now() - mountRef.current);
      devLog(`[영수증] 데이터 준비: +${dataReadyMsRef.current}ms`);
      timing.mark("이름 준비 (대기 후)");
      setReady(true);
    }
  }, [wishType, ready]);

  // 데이터 + 폰트 모두 준비되면 fade-in
  useEffect(() => {
    if (!ready || !fontReady) return;
    const displayMs = Math.round(performance.now() - mountRef.current);
    devLog(
      `[영수증] 표시: +${displayMs}ms | 데이터 +${dataReadyMsRef.current}ms | 폰트 +${fontReadyMsRef.current}ms`
    );
    timing.mark("영수증 표시");
    const t = setTimeout(() => { setOpacity(1); playReceipt(); }, 20);
    return () => clearTimeout(t);
  }, [ready, fontReady]);

  const handleTap = useCallback(
    (e: React.PointerEvent | React.MouseEvent) => {
      e.stopPropagation();
      if (firedRef.current) return;
      firedRef.current = true;
      setOpacity(0);
      setTimeout(() => {
        devLog("상태: receipt → floor");
        advanceToFloor();
      }, 350);
    },
    [advanceToFloor]
  );

  const displayNumber = wishId ?? pullNumber;
  const thick = statInfo(serverThickPct, strandThickness);
  const curl = statInfo(serverCurlPct, strandCurl);

  // API 응답 대기 중: 영수증 자리에 짧은 안내 표시
  if (!ready) {
    return (
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 600,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "flex-end",
          paddingBottom: "22%",
          pointerEvents: "none",
        }}
      >
        <span
          style={{
            fontFamily: UI_FONT,
            fontSize: 14,
            color: "rgba(90,62,43,0.5)",
            letterSpacing: "0.06em",
          }}
        >
          수염 감정 중...
        </span>
      </div>
    );
  }

  return (
    <div
      data-testid="strand-receipt"
      onPointerDown={() => playTick()}
      onClick={handleTap}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 600,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "flex-end",
        paddingBottom: "22%",
        cursor: "pointer",
        WebkitTapHighlightColor: "transparent",
        opacity,
        transition: "opacity 0.35s",
        pointerEvents: opacity === 0 ? "none" : "auto",
      }}
    >
      {/* drop-shadow가 톱니 + 카드 본체를 하나의 형태로 감싸서 그림자를 적용 */}
      <div
        style={{
          width: "min(88vw, 360px)",
          filter: "drop-shadow(0 6px 22px rgba(0,0,0,0.13))",
        }}
      >
        <ZigzagEdge />

        {/* 카드 본체 */}
        <div
          style={{
            position: "relative",
            background: CARD_BG,
            padding: "16px 24px 20px",
          }}
        >
          <OverlayDebugLabel name="StrandInfoCard" phase={useGameStore.getState().phase} />
          {/* 1. 작은 라벨 */}
          <div
            style={{
              textAlign: "center",
              fontFamily: UI_FONT,
              fontSize: 13,
              color: "#a08060",
              letterSpacing: "0.02em",
            }}
          >
            산타의{" "}
            <span style={{ color: "#7a5c3f" }}>
              {displayNumber.toLocaleString()}
            </span>
            번째 수염
          </div>

          {/* 2. 주인공: 수염 유형 (최대 2줄) */}
          {wishType && (
            <div
              className="line-clamp-2"
              style={{
                textAlign: "center",
                fontFamily: LETTER_FONT,
                fontSize: 28,
                fontWeight: 700,
                color: "#3d2b1f",
                lineHeight: 1.3,
                marginTop: 6,
                wordBreak: "keep-all",
              }}
            >
              {wishType}
            </div>
          )}

          {/* 3. 얇은 점선 구분선 */}
          <div
            style={{
              borderTop: "1px dashed rgba(90,62,43,0.22)",
              margin: wishType ? "14px 0 12px" : "12px 0",
            }}
          />

          {/* 4. 능력치 바 */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <StatBar
              label="굵기"
              filledCells={thick.filledCells}
              pctLabel={thick.pctLabel}
            />
            <StatBar
              label="곱슬"
              filledCells={curl.filledCells}
              pctLabel={curl.pctLabel}
            />
          </div>

          {/* 5. 얇은 점선 구분선 */}
          <div
            style={{
              borderTop: "1px dashed rgba(90,62,43,0.22)",
              margin: "14px 0 12px",
            }}
          />

          {/* 6. 탭해서 계속 */}
          <div
            style={{
              textAlign: "center",
              fontFamily: UI_FONT,
              fontSize: 12,
              color: "rgba(90,62,43,0.5)",
              letterSpacing: "0.08em",
              animation: "tapContinueBlink 1.6s ease-in-out infinite",
            }}
          >
            탭해서 계속
          </div>
        </div>

        <ZigzagEdge flip />
      </div>
    </div>
  );
}

export function StrandInfoCard() {
  const phase = useGameStore((s) => s.phase);
  if (phase !== "receipt") return null;
  return <CardContent />;
}
