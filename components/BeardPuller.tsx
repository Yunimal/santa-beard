"use client";
import { useRef, useCallback, useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import type { StrandData } from "./SantaBeard";
import { overlayStore } from "@/stores/overlayStore";
import { grabDebugStore } from "@/stores/grabDebugStore";

type PullState = "idle" | "grabbing" | "popped" | "released";

type GrabSession = {
  pointerId: number;
  strandId: number;
  grabPoint: THREE.Vector3;
  plane: THREE.Plane;
};

export function useBeardPuller({
  strandData,
  shuffleOrder,
  onPulled,
}: {
  strandData: StrandData[];
  shuffleOrder: number[];
  onPulled: (id: number) => void;
}) {
  const { camera, controls, gl } = useThree();

  const { popDistance, grabRadius, grabSamples, showGrabDebug } = useControls("수염 뽑기", {
    popDistance:   { value: 0.3, min: 0.05, max: 1.0, step: 0.01, label: "뽑히는 거리" },
    grabRadius:    { value: 40,  min: 10,   max: 120,  step: 5,    label: "잡기 반경 (px)" },
    grabSamples:   { value: 4,   min: 2,    max: 8,    step: 1,    label: "가닥당 판정 지점 수" },
    showGrabDebug: { value: false, label: "잡기 반경 보기" },
  });

  // leva 값 → grabDebugStore 동기화
  useEffect(() => {
    grabDebugStore.update({ show: showGrabDebug, grabRadius, grabSamples });
  }, [showGrabDebug, grabRadius, grabSamples]);

  const stateRef      = useRef<PullState>("idle");
  const grabRef       = useRef<GrabSession | null>(null);
  const raycasterRef  = useRef(new THREE.Raycaster());
  const hitRef        = useRef(new THREE.Vector3());
  const ndcRef        = useRef(new THREE.Vector2());

  const popDistRef      = useRef(popDistance);
  const onPulledRef     = useRef(onPulled);
  const strandDataRef   = useRef(strandData);
  const shuffleOrderRef = useRef(shuffleOrder);
  const controlsRef     = useRef<any>(controls);
  useEffect(() => { popDistRef.current      = popDistance;  }, [popDistance]);
  useEffect(() => { onPulledRef.current     = onPulled;     }, [onPulled]);
  useEffect(() => { strandDataRef.current   = strandData;   }, [strandData]);
  useEffect(() => { shuffleOrderRef.current = shuffleOrder; }, [shuffleOrder]);
  useEffect(() => { controlsRef.current     = controls;     }, [controls]);

  const setOrbit = useCallback((enabled: boolean) => {
    if (controlsRef.current) controlsRef.current.enabled = enabled;
  }, []);

  const transition = useCallback((from: PullState, to: PullState, strandId?: number) => {
    stateRef.current = to;
    console.log(`상태: ${from} → ${to}${strandId !== undefined ? ` (#${strandId})` : ""}`);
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

      const tension = Math.min(
        1,
        hitRef.current.distanceTo(grabRef.current.grabPoint) / popDistRef.current,
      );

      if (tension >= 1) {
        const { strandId } = grabRef.current;
        grabRef.current = null;
        setOrbit(true);
        transition("grabbing", "popped", strandId);
        onPulledRef.current(strandId);
        transition("popped", "idle");
        overlayStore.update({ pullState: "idle", pullStrandId: -1, pullTension: 0 });
      } else {
        const sid = grabRef.current.strandId;
        overlayStore.update({ pullState: "grabbing", pullStrandId: sid, pullTension: tension });
      }
    };

    const onRelease = () => {
      if (stateRef.current !== "grabbing" || !grabRef.current) return;
      const { strandId } = grabRef.current;
      grabRef.current = null;
      setOrbit(true);
      transition("grabbing", "released", strandId);
      transition("released", "idle");
      overlayStore.update({ pullState: "idle", pullStrandId: -1, pullTension: 0 });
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
  ) => {
    if (stateRef.current !== "idle") return;
    gl.domElement.setPointerCapture(pointerId);
    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, grabPoint);
    grabRef.current = { pointerId, strandId, grabPoint, plane };
    transition("idle", "grabbing", strandId);
    overlayStore.update({ pullState: "grabbing", pullStrandId: strandId, pullTension: 0 });
    setOrbit(false);
  }, [gl, camera, transition, setOrbit]);

  const isIdle = useCallback(() => stateRef.current === "idle", []);

  return { startGrab, isIdle };
}
