"use client";
import React, { useRef, useCallback, useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import type { StrandData } from "./beardSampling";
import { overlayStore } from "@/stores/overlayStore";
import { grabDebugStore } from "@/stores/grabDebugStore";
import { devLog } from "@/lib/devMode";
import {
  startPull, updatePullTension, releasePull, popPull,
  pullAudioParams, syncPullParams,
} from "@/lib/pullAudio";

type PullState = "idle" | "grabbing" | "popped" | "released";

type GrabSession = {
  pointerId: number;
  strandId: number;
  grabPoint: THREE.Vector3;
  grabStartLocal: THREE.Vector3;  // 잡는 순간 손가락 위치 (GLB 로컬)
  plane: THREE.Plane;
};

export function useBeardPuller({
  strandData,
  shuffleOrder,
  onPulled,
  meshRef,
}: {
  strandData: StrandData[];
  shuffleOrder: number[];
  onPulled: (id: number) => void;
  meshRef: React.RefObject<THREE.InstancedMesh | null>;
}) {
  const { camera, controls, gl } = useThree();

  const { popDistance, grabRadius, grabSamples, showGrabDebug } = useControls("수염 뽑기", {
    popDistance:   { value: 0.35, min: 0.05, max: 1.5, step: 0.01, label: "뽑히는 거리 (로컬)" },
    grabRadius:    { value: 40,  min: 10,   max: 120,  step: 5,    label: "잡기 반경 (px)" },
    grabSamples:   { value: 4,   min: 2,    max: 8,    step: 1,    label: "가닥당 판정 지점 수" },
    showGrabDebug: { value: false, label: "잡기 반경 보기" },
  });

  const {
    pullFreqMin, pullFreqMax,
    pullVibratoRate, pullVibratoDepth,
    pullVolume, pullReleaseMs, pullPopVolume,
  } = useControls("당기는 소리", {
    pullFreqMin:      { value: 180,  min: 60,  max: 500,  step: 10,   label: "최저 음 (Hz)" },
    pullFreqMax:      { value: 640,  min: 300, max: 1200, step: 10,   label: "최고 음 (Hz)" },
    pullVibratoRate:  { value: 6,    min: 1,   max: 20,   step: 0.5,  label: "비브라토 속도 (Hz)" },
    pullVibratoDepth: { value: 10,   min: 0,   max: 50,   step: 1,    label: "비브라토 깊이 (Hz)" },
    pullVolume:       { value: 0.18, min: 0,   max: 1,    step: 0.01, label: "볼륨" },
    pullReleaseMs:    { value: 300,  min: 50,  max: 800,  step: 10,   label: "뿌웅 길이 (ms)" },
    pullPopVolume:    { value: 0.22, min: 0,   max: 1,    step: 0.01, label: "뽁! 볼륨" },
  });

  // leva 값 → grabDebugStore 동기화 (Leva가 undefined를 반환하는 경우 fallback)
  useEffect(() => {
    grabDebugStore.update({
      show:        showGrabDebug ?? false,
      grabRadius:  grabRadius    ?? 40,
      grabSamples: grabSamples   ?? 4,
    });
  }, [showGrabDebug, grabRadius, grabSamples]);

  // leva 값 → pullAudioParams 동기화
  useEffect(() => {
    pullAudioParams.freqMin      = pullFreqMin      ?? 180;
    pullAudioParams.freqMax      = pullFreqMax      ?? 640;
    pullAudioParams.vibratoRate  = pullVibratoRate  ?? 6;
    pullAudioParams.vibratoDepth = pullVibratoDepth ?? 10;
    pullAudioParams.volume       = pullVolume       ?? 0.18;
    pullAudioParams.releaseMs    = pullReleaseMs    ?? 300;
    pullAudioParams.popVolume    = pullPopVolume    ?? 0.22;
    syncPullParams();
  }, [pullFreqMin, pullFreqMax, pullVibratoRate, pullVibratoDepth, pullVolume, pullReleaseMs, pullPopVolume]);

  const stateRef      = useRef<PullState>("idle");
  const grabRef       = useRef<GrabSession | null>(null);
  const raycasterRef  = useRef(new THREE.Raycaster());
  const hitRef        = useRef(new THREE.Vector3());
  const ndcRef        = useRef(new THREE.Vector2());

  const popDistRef      = useRef(popDistance ?? 0.35);
  const onPulledRef     = useRef(onPulled);
  const strandDataRef   = useRef(strandData);
  const shuffleOrderRef = useRef(shuffleOrder);
  const controlsRef     = useRef<any>(controls);
  const meshRefRef      = useRef(meshRef);
  const invMat          = useRef(new THREE.Matrix4());
  useEffect(() => { popDistRef.current      = popDistance ?? 0.35; }, [popDistance]);
  useEffect(() => { onPulledRef.current     = onPulled;     }, [onPulled]);
  useEffect(() => { strandDataRef.current   = strandData;   }, [strandData]);
  useEffect(() => { shuffleOrderRef.current = shuffleOrder; }, [shuffleOrder]);
  useEffect(() => { controlsRef.current     = controls;     }, [controls]);
  useEffect(() => { meshRefRef.current      = meshRef;      }, [meshRef]);
  useEffect(() => { overlayStore.update({ pullPopDist: popDistance ?? 0.35 }); }, [popDistance]);

  const setOrbit = useCallback((enabled: boolean) => {
    if (controlsRef.current) controlsRef.current.enabled = enabled;
  }, []);

  const transition = useCallback((from: PullState, to: PullState, strandId?: number) => {
    stateRef.current = to;
    devLog(`상태: ${from} → ${to}${strandId !== undefined ? ` (#${strandId})` : ""}`);
  }, []);

  useEffect(() => {
    const canvas = gl.domElement;

    const onMove = (e: PointerEvent) => {
      if (stateRef.current !== "grabbing" || !grabRef.current) return;

      const rect = canvas.getBoundingClientRect();
      ndcRef.current.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycasterRef.current.setFromCamera(ndcRef.current, camera);
      if (!raycasterRef.current.ray.intersectPlane(grabRef.current.plane, hitRef.current)) return;

      // 월드 → GLB 로컬 변환 (Santa <group scale={3}> 보정)
      const mesh = meshRefRef.current?.current;
      if (mesh) invMat.current.copy(mesh.matrixWorld).invert();
      const hitLocal  = hitRef.current.clone().applyMatrix4(invMat.current);
      const dragLocal = hitLocal.clone().sub(grabRef.current.grabStartLocal);
      const dragDist  = dragLocal.length();

      const tension = Math.min(1, dragDist / popDistRef.current);

      if (tension >= 1) {
        const { strandId } = grabRef.current;
        const pd = dragLocal.clone().normalize();  // GLB 로컬 뽑히는 방향
        grabRef.current = null;
        setOrbit(true);
        popPull();
        transition("grabbing", "popped", strandId);
        onPulledRef.current(strandId);
        transition("popped", "idle");
        overlayStore.update({
          pullState: "idle", pullStrandId: strandId, pullTension: 0,
          pullEndReason: "popped",
          pullPopDir:    [pd.x, pd.y, pd.z],
          pullFingerPos: [hitLocal.x, hitLocal.y, hitLocal.z],
          pullDragDist:  dragDist,
        });
      } else {
        const sid = grabRef.current.strandId;
        updatePullTension(tension);
        overlayStore.update({
          pullState: "grabbing", pullStrandId: sid, pullTension: tension,
          pullFingerPos: [hitLocal.x, hitLocal.y, hitLocal.z],
          pullDragDist:  dragDist,
          lastPointerEvent: "pointermove",
        });
      }
    };

    const onRelease = (e: PointerEvent) => {
      overlayStore.update({ lastPointerEvent: e.type });
      if (e.type === "pointercancel") {
        console.warn("pointercancel 수신 — 브라우저가 터치를 가로챔. touch-action: none 미적용 가능성");
      }
      if (stateRef.current !== "grabbing" || !grabRef.current) return;
      const { strandId } = grabRef.current;
      grabRef.current = null;
      setOrbit(true);
      releasePull();
      transition("grabbing", "released", strandId);
      transition("released", "idle");
      overlayStore.update({ pullState: "idle", pullStrandId: strandId, pullTension: 0, pullEndReason: "released", pullDragDist: 0 });
    };

    canvas.addEventListener("pointermove",        onMove);
    canvas.addEventListener("pointerup",          onRelease);
    canvas.addEventListener("pointercancel",      onRelease);
    canvas.addEventListener("lostpointercapture", onRelease);
    return () => {
      canvas.removeEventListener("pointermove",        onMove);
      canvas.removeEventListener("pointerup",          onRelease);
      canvas.removeEventListener("pointercancel",      onRelease);
      canvas.removeEventListener("lostpointercapture", onRelease);
    };
  }, [gl, camera, setOrbit, transition]);

  const startGrab = useCallback((
    strandId: number,
    grabPoint: THREE.Vector3,
    pointerId: number,
    clientX: number,
    clientY: number,
  ) => {
    if (stateRef.current !== "idle") return;
    gl.domElement.setPointerCapture(pointerId);

    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, grabPoint);

    // 잡는 순간 손가락 위치를 카메라 평면에서 구함 → GLB 로컬로 변환
    const rect = gl.domElement.getBoundingClientRect();
    ndcRef.current.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycasterRef.current.setFromCamera(ndcRef.current, camera);
    const grabStartWorld = new THREE.Vector3();
    if (!raycasterRef.current.ray.intersectPlane(plane, grabStartWorld)) {
      grabStartWorld.copy(grabPoint);  // 평면 평행 등 예외 시 뿌리로 대체
    }
    const mesh = meshRefRef.current?.current;
    if (mesh) invMat.current.copy(mesh.matrixWorld).invert();
    const grabStartLocal = grabStartWorld.clone().applyMatrix4(invMat.current);

    grabRef.current = { pointerId, strandId, grabPoint, grabStartLocal, plane };
    startPull();
    transition("idle", "grabbing", strandId);
    overlayStore.update({
      pullState: "grabbing", pullStrandId: strandId, pullTension: 0,
      pullFingerPos: [grabStartLocal.x, grabStartLocal.y, grabStartLocal.z],
      pullGrabStartLocal: [grabStartLocal.x, grabStartLocal.y, grabStartLocal.z],
      pullDragDist: 0,
      pullEndReason: "none",
    });
    setOrbit(false);
  }, [gl, camera, transition, setOrbit]);

  const isIdle = useCallback(() => stateRef.current === "idle", []);

  return { startGrab, isIdle };
}
