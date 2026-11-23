"use client";
import { useEffect, useRef, useState } from "react";
import { overlayStore } from "@/stores/overlayStore";
import { useGameStore } from "@/stores/gameStore";

type MsgEntry = { text: string; size: number; bold: boolean };
type DisplayState =
  | { kind: "none" }
  | { kind: "base"; text: string }   // 둥둥 뜨는 힌트
  | { kind: "msg"; text: string; size: number; bold: boolean; animKey: number };

const BASE_HINT_TEXT = "산타의 수염을 뽑아주세요!";
const URGENT_TEXT    = "빠르게 당겨주세요!";

const LOW_STEPS: MsgEntry[] = [
  { text: "더 세게 당겨주세요!", size: 16, bold: false },
  { text: "더 빠르게!",          size: 19, bold: false },
  { text: "더더!",               size: 23, bold: false },
  { text: "조금만 더!!",         size: 28, bold: true  },
];

const NEAR_DONE:    MsgEntry = { text: "거의 다 왔어요!",             size: 18, bold: false };
const RELEASED_MSG: MsgEntry = { text: "앗, 놓쳤어요! 다시 잡아보세요", size: 15, bold: false };
const URGENT_MSG:   MsgEntry = { text: URGENT_TEXT,                    size: 17, bold: false };

const LOW_THRESHOLD      = 0.5;
const HIGH_THRESHOLD     = 0.8;
const FIRST_DELAY        = 1500;
const ESCALATE_EVERY     = 2000;
const MIN_DURATION       = 800;
const RELEASED_SHOW_MS   = 2500;
const BASE_HINT_DELAY_MS = 1000; // 카메라 줌인 전환(1.0s) 대기

export function PullCoachOverlay({ urgentThresholdSec }: { urgentThresholdSec: number }) {
  const [display, setDisplay] = useState<DisplayState>({ kind: "none" });

  const urgentThresholdRef = useRef(urgentThresholdSec);
  useEffect(() => { urgentThresholdRef.current = urgentThresholdSec; }, [urgentThresholdSec]);

  const prevPullStateRef = useRef("idle");
  const lowSinceRef      = useRef<number | null>(null);
  const stepRef          = useRef(-1);
  const lastMsgTimeRef   = useRef(0);
  const isNearDoneRef    = useRef(false);
  const releasedUntilRef = useRef<number | null>(null);
  const animKeyRef       = useRef(0);
  const rafRef           = useRef(0);
  const sentAtRef        = useRef<number | null>(null);
  const displayRef       = useRef<DisplayState>({ kind: "none" });

  useEffect(() => {
    const setDisp = (d: DisplayState) => {
      displayRef.current = d;
      setDisplay(d);
    };

    const showMsg = (entry: MsgEntry) => {
      animKeyRef.current++;
      lastMsgTimeRef.current = performance.now();
      setDisp({ kind: "msg", ...entry, animKey: animKeyRef.current });
    };

    const clearMsg = () => {
      if (displayRef.current.kind === "msg") setDisp({ kind: "none" });
    };

    const tick = () => {
      const { pullState, pullTension, pullEndReason } = overlayStore.get();
      const phase = useGameStore.getState().phase;
      const now   = performance.now();
      const prevPull = prevPullStateRef.current;

      // phase "sent" 진입 시각 추적
      if (phase === "sent") {
        if (sentAtRef.current === null) sentAtRef.current = now;
      } else {
        sentAtRef.current = null;
      }

      // "sent"가 아니면 모두 초기화
      if (phase !== "sent") {
        if (displayRef.current.kind !== "none") setDisp({ kind: "none" });
        releasedUntilRef.current = null;
        lowSinceRef.current      = null;
        stepRef.current          = -1;
        isNearDoneRef.current    = false;
        prevPullStateRef.current = pullState;
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      const sentAt      = sentAtRef.current ?? now;
      const baseReady   = now - sentAt >= BASE_HINT_DELAY_MS;
      const urgentFlag  = now - sentAt >= BASE_HINT_DELAY_MS + urgentThresholdRef.current * 1000;

      // 새 잡기 세션 시작
      if (pullState === "grabbing" && prevPull !== "grabbing") {
        setDisp({ kind: "none" });
        lowSinceRef.current      = null;
        stepRef.current          = -1;
        isNearDoneRef.current    = false;
        releasedUntilRef.current = null;
        lastMsgTimeRef.current   = 0;
      }

      if (pullState === "grabbing") {
        if (pullTension >= HIGH_THRESHOLD) {
          // "거의 다 왔어요!" — 긴급 여부 무관하게 항상 우선
          if (!isNearDoneRef.current && now - lastMsgTimeRef.current >= MIN_DURATION) {
            isNearDoneRef.current = true;
            stepRef.current       = -1;
            lowSinceRef.current   = null;
            showMsg(NEAR_DONE);
          }
        } else {
          if (isNearDoneRef.current) {
            if (now - lastMsgTimeRef.current >= MIN_DURATION) {
              isNearDoneRef.current = false;
              clearMsg();
            }
          } else if (urgentFlag) {
            // 긴급: LOW_STEPS 대기 없이 바로 표시
            const notShowing = displayRef.current.kind !== "msg" ||
              displayRef.current.text !== URGENT_TEXT;
            if (notShowing) {
              const canShow = displayRef.current.kind === "none" ||
                now - lastMsgTimeRef.current >= MIN_DURATION;
              if (canShow) showMsg(URGENT_MSG);
            }
          } else if (pullTension < LOW_THRESHOLD) {
            if (lowSinceRef.current === null) lowSinceRef.current = now;
            const elapsed = now - lowSinceRef.current;
            const step    = stepRef.current;
            if (step === -1 && elapsed >= FIRST_DELAY) {
              stepRef.current = 0;
              showMsg(LOW_STEPS[0]);
            } else if (step >= 0 && step < LOW_STEPS.length - 1) {
              const nextAt = FIRST_DELAY + ESCALATE_EVERY * (step + 1);
              if (elapsed >= nextAt && now - lastMsgTimeRef.current >= MIN_DURATION) {
                stepRef.current++;
                showMsg(LOW_STEPS[stepRef.current]);
              }
            }
          } else {
            lowSinceRef.current = null;
            if (stepRef.current >= 0 && now - lastMsgTimeRef.current >= MIN_DURATION) {
              stepRef.current = -1;
              clearMsg();
            }
          }
        }
      } else if (pullState === "idle") {
        if (prevPull === "grabbing") {
          lowSinceRef.current   = null;
          stepRef.current       = -1;
          isNearDoneRef.current = false;
          if (pullEndReason === "released") {
            releasedUntilRef.current = now + RELEASED_SHOW_MS;
            showMsg(RELEASED_MSG);
          } else {
            // popped: phase가 곧 바뀌므로 none
            releasedUntilRef.current = null;
            setDisp({ kind: "none" });
          }
        } else if (releasedUntilRef.current !== null) {
          if (now >= releasedUntilRef.current) {
            releasedUntilRef.current = null;
            // 만료 → 기본/긴급 힌트로 복귀
            const hintText = urgentFlag ? URGENT_TEXT : BASE_HINT_TEXT;
            setDisp(baseReady ? { kind: "base", text: hintText } : { kind: "none" });
          }
        } else {
          // 평상시 idle: 기본 또는 긴급 힌트
          if (baseReady) {
            const hintText    = urgentFlag ? URGENT_TEXT : BASE_HINT_TEXT;
            const cur         = displayRef.current;
            const needsUpdate = cur.kind !== "base" || cur.text !== hintText;
            if (needsUpdate) setDisp({ kind: "base", text: hintText });
          }
        }
      }

      prevPullStateRef.current = pullState;
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  if (display.kind === "none") return null;

  const wrapperStyle: React.CSSProperties = {
    position: "fixed",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%)",
    zIndex: 450,
    pointerEvents: "none",
    textAlign: "center",
  };

  const textBase: React.CSSProperties = {
    fontFamily: "var(--font-letter), 'Gaegu', cursive",
    color: "#5a3e2b",
    textShadow: "0 1px 10px rgba(255,251,234,0.95), 0 0 20px rgba(255,251,234,0.7)",
    whiteSpace: "nowrap",
    userSelect: "none",
  };

  if (display.kind === "base") {
    return (
      <div style={wrapperStyle}>
        <div style={{
          ...textBase,
          fontSize: 18,
          animation: "pullHintFloat 2.4s ease-in-out infinite",
        }}>
          {display.text}
        </div>
      </div>
    );
  }

  return (
    <div style={wrapperStyle}>
      <div
        key={display.animKey}
        style={{
          ...textBase,
          fontSize: display.size,
          fontWeight: display.bold ? 700 : 400,
          animation: "coachPop 0.42s cubic-bezier(0.34, 1.56, 0.64, 1) forwards",
          transformOrigin: "center",
        }}
      >
        {display.text}
      </div>
    </div>
  );
}
