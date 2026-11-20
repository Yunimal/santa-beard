"use client";
import { useMemo, useRef, useEffect, useState } from "react";
import { useGLTF } from "@react-three/drei";
import { useControls } from "leva";
import * as THREE from "three";
import { type RegionData } from "./BeardPainter";
import { useBeardPuller } from "./BeardPuller";
import { sampleBeardSurface, buildStrandData } from "./beardSampling";
import { useBeardPicking } from "./beardPicking";
import { BeardStrands } from "./BeardStrands";
import { overlayStore } from "@/stores/overlayStore";
import { useGameStore } from "@/stores/gameStore";

export type { StrandData } from "./beardSampling";

export function SantaBeard({
  faceX,
  pulledIds = [],
  paintMode = false,
}: {
  faceX: number;
  pulledIds?: number[];
  paintMode?: boolean;
}) {
  const { scene } = useGLTF("/models/santa-head.glb");

  const [regionData, setRegionData] = useState<{
    jaw: Set<number>;
    sideburn: Set<number>;
  } | null>(null);

  useEffect(() => {
    fetch("/beard-region.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: RegionData | null) => {
        if (!data) return;
        setRegionData({
          jaw:      new Set(data.jaw ?? []),
          sideburn: new Set(data.sideburn ?? []),
        });
      })
      .catch(() => {});
  }, []);

  const {
    beardAmount, jawCount, sideburnCount,
    maxLen, minLen, sideburnLen,
    symMode, showRoots, showStats,
  } = useControls("수염 가닥", {
    beardAmount:   { value: 1.0,  min: 0, max: 1,     step: 0.01,  label: "수염량 (0~1)" },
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

  const [internalPulledIds, setInternalPulledIds] = useState<number[]>([]);
  const { startGrab, isIdle } = useBeardPuller({
    strandData,
    shuffleOrder,
    onPulled: (id) => {
      setInternalPulledIds((prev) => [...prev, id]);
      markPulled();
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
    beardAmount,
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
      beardAmount={beardAmount}
      showRoots={showRoots}
      outerRef={outerRef}
      faceX={faceX}
    />
  );
}
