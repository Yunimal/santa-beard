"use client";
import { useMemo, useRef, useEffect, useState, useCallback } from "react";
import { useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type RegionData } from "./BeardPainter";
import { useBeardPuller } from "./BeardPuller";
import { sampleBeardSurface, buildStrandData } from "./beardSampling";
import { useBeardPicking } from "./beardPicking";
import { BeardStrands } from "./BeardStrands";
import { overlayStore } from "@/stores/overlayStore";
import { useGameStore } from "@/stores/gameStore";
import { devLog, timing } from "@/lib/devMode";
import { TARGET_PULLS, START_AT, END_AT, computeBeardAmount } from "@/lib/beardConfig";

export type { StrandData } from "./beardSampling";

export function SantaBeard({
  faceX,
  pulledIds = [],
  paintMode = false,
  regionData: regionDataProp = null,
}: {
  faceX: number;
  pulledIds?: number[];
  paintMode?: boolean;
  regionData?: RegionData | null;
}) {
  const { scene } = useGLTF("/models/santa-head.glb");

  const regionData = useMemo(() => {
    if (!regionDataProp) return null;
    return {
      jaw:      new Set(regionDataProp.jaw ?? []),
      sideburn: new Set(regionDataProp.sideburn ?? []),
    };
  }, [regionDataProp]);

  // ── 수염 양 (서버 연동) ──────────────────────────────────────────────────
  const { overrideServer, manualAmount } = useControls("수염 양", {
    overrideServer: { value: false, label: "서버 값 대신 직접 조절" },
    manualAmount:   { value: 1.0,  min: 0, max: 1, step: 0.01, label: "amount" },
  });
  const overrideServerRef  = useRef(overrideServer);
  const manualAmountRef    = useRef(manualAmount);
  useEffect(() => { overrideServerRef.current = overrideServer; }, [overrideServer]);
  useEffect(() => { manualAmountRef.current   = manualAmount;   }, [manualAmount]);

  const serverAmountRef    = useRef(1.0);
  const optimisticCountRef = useRef(0);
  const targetAmountRef    = useRef(1.0);
  const currentAmountRef   = useRef(1.0);
  const lastSetAmountRef   = useRef(1.0);
  const finaleTriggeredRef = useRef(false);
  const [displayAmount, setDisplayAmount] = useState(1.0);

  const fetchBeardState = useCallback(async () => {
    try {
      const res = await fetch("/api/beard-state");
      if (!res.ok) return;
      const data = await res.json() as {
        pulledCount: number; target: number;
        startAt: string; endAt: string; amount: number;
      };

      let now = new Date();
      if (process.env.NODE_ENV !== "production") {
        const nowParam = new URLSearchParams(window.location.search).get("now");
        if (nowParam) now = new Date(nowParam);
      }

      const amount = computeBeardAmount(data.pulledCount, now);
      serverAmountRef.current   = amount;
      optimisticCountRef.current = 0;
      if (!overrideServerRef.current) {
        targetAmountRef.current = amount;
      }

      const start  = new Date(START_AT).getTime();
      const end    = new Date(END_AT).getTime();
      const t      = now.getTime();
      const datePct = t < start ? 0 : t > end ? 1 : (t - start) / (end - start);
      overlayStore.update({
        beardStateInfo: `수염 남음 ${Math.round(amount * 100)}% (뽑힌 수 ${data.pulledCount} / 목표 ${data.target}, 날짜 ${Math.round(datePct * 100)}%)`,
      });
    } catch {
      // silent
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fetchBeardState();
    const id = setInterval(fetchBeardState, 60_000);
    return () => clearInterval(id);
  }, [fetchBeardState]);

  // leva override → target 즉시 반영
  useEffect(() => {
    if (overrideServer) {
      targetAmountRef.current = manualAmount;
    } else {
      targetAmountRef.current = Math.max(
        0,
        serverAmountRef.current - optimisticCountRef.current / TARGET_PULLS,
      );
    }
  }, [overrideServer, manualAmount]);

  // 부드러운 보간 (useFrame: canvas 안)
  useFrame((_, delta) => {
    const target = targetAmountRef.current;
    const cur    = currentAmountRef.current;
    if (Math.abs(cur - target) > 0.00001) {
      const next = cur + (target - cur) * Math.min(1, delta * 1.5);
      currentAmountRef.current = next;
      if (Math.abs(next - lastSetAmountRef.current) >= 0.002) {
        lastSetAmountRef.current = next;
        setDisplayAmount(next);
      }
    }
    if (target <= 0 && cur < 0.005 && !finaleTriggeredRef.current) {
      finaleTriggeredRef.current = true;
      devLog("피날레!");
    }
  });

  const {
    jawCount, sideburnCount,
    maxLen, minLen, sideburnLen,
    symMode, showRoots, showStats,
  } = useControls("수염 가닥", {
    jawCount:      { value: 2500, min: 50, max: 2500,  step: 50,    label: "턱 가닥 수" },
    sideburnCount: { value: 500,  min: 20, max: 500,   step: 20,    label: "구레나룻 (한쪽)" },
    maxLen:        { value: 0.34, min: 0.08, max: 0.50, step: 0.005, label: "최대 길이 (턱 아래)" },
    minLen:        { value: 0.10, min: 0.03, max: 0.20, step: 0.005, label: "최소 길이 (턱 옆)" },
    sideburnLen:   { value: 0.11, min: 0.02, max: 0.15, step: 0.005, label: "구레나룻 길이" },
    symMode:       { value: false,                                      label: "수염 좌우 대칭 모드" },
    showRoots:     { value: false,                                      label: "뿌리 디버그" },
    showStats:     { value: true,                                       label: "FPS/가닥 수 표시" },
  });

  const sampledPoints = useMemo(
    () => sampleBeardSurface(scene, regionData),
    [scene, regionData],
  );

  const { strandData, shuffleOrder } = useMemo(
    () => buildStrandData(sampledPoints, {
      jawCount, sideburnCount,
      maxLen, minLen, sideburnLen,
      faceX, symMode,
    }),
    [sampledPoints, jawCount, sideburnCount, maxLen, minLen, sideburnLen, faceX, symMode],
  );

  const outerRef = useRef<THREE.InstancedMesh>(null);
  const markPulled = useGameStore((s) => s.markPulled);
  const mountKey  = useGameStore((s) => s.mountKey);

  const [internalPulledIds, setInternalPulledIds] = useState<number[]>([]);

  // 안전 검사로 막혀서 쓰기 화면으로 돌아올 때: 뽑힌 수염 슬롯 복원 + 낙관적 수염 양 복원
  useEffect(() => {
    setInternalPulledIds([]);
    optimisticCountRef.current = 0;
    if (!overrideServerRef.current) {
      targetAmountRef.current = serverAmountRef.current;
    }
  }, [mountKey]);
  const { startGrab, isIdle } = useBeardPuller({
    strandData,
    shuffleOrder,
    onPulled: (id) => {
      timing.mark("수염 뽑힘(pop)");
      setInternalPulledIds((prev) => [...prev, id]);
      markPulled();
      // 낙관적 업데이트: 서버 응답 전에 내 화면에서 먼저 1가닥 줄임
      if (!overrideServerRef.current) {
        optimisticCountRef.current += 1;
        targetAmountRef.current = Math.max(
          0,
          serverAmountRef.current - optimisticCountRef.current / TARGET_PULLS,
        );
      }
    },
    meshRef: outerRef,
  });

  const allPulledIds = useMemo(
    () => [...pulledIds, ...internalPulledIds],
    [pulledIds, internalPulledIds],
  );

  useBeardPicking({
    outerRef,
    strandData,
    shuffleOrder,
    beardAmount: displayAmount,
    pulledIds: allPulledIds,
    startGrab,
    isIdle,
  });

  useEffect(() => { overlayStore.update({ strandCount: strandData.length }); }, [strandData]);
  useEffect(() => { overlayStore.update({ showStats }); }, [showStats]);

  if (paintMode) return null;

  return (
    <BeardStrands
      strandData={strandData}
      shuffleOrder={shuffleOrder}
      pulledIds={allPulledIds}
      beardAmount={displayAmount}
      showRoots={showRoots}
      outerRef={outerRef}
      faceX={faceX}
    />
  );
}
