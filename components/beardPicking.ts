import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { StrandData } from "./beardSampling";
import { grabDebugStore } from "@/stores/grabDebugStore";
import { devLog } from "@/lib/devMode";
import { useGameStore } from "@/stores/gameStore";

type BeardPickingProps = {
  outerRef: React.RefObject<THREE.InstancedMesh | null>;
  strandData: StrandData[];
  shuffleOrder: number[];
  beardAmount: number;
  pulledIds: number[];
  startGrab: (strandId: number, grabPoint: THREE.Vector3, pointerId: number, clientX: number, clientY: number) => void;
  isIdle: () => boolean;
};

export function useBeardPicking({
  outerRef,
  strandData,
  shuffleOrder,
  beardAmount,
  pulledIds,
  startGrab,
  isIdle,
}: BeardPickingProps) {
  const { camera, gl } = useThree();

  // Stable refs for the DOM handler (avoids stale closures)
  const strandDataRef   = useRef(strandData);
  const shuffleOrderRef = useRef(shuffleOrder);
  const beardAmountRef  = useRef(beardAmount);
  const pulledIdsRef    = useRef(pulledIds);
  const startGrabRef    = useRef(startGrab);
  const isIdleRef       = useRef(isIdle);
  useEffect(() => { strandDataRef.current   = strandData;   }, [strandData]);
  useEffect(() => { shuffleOrderRef.current = shuffleOrder; }, [shuffleOrder]);
  useEffect(() => { beardAmountRef.current  = beardAmount;  }, [beardAmount]);
  useEffect(() => { pulledIdsRef.current    = pulledIds;    }, [pulledIds]);
  useEffect(() => { startGrabRef.current    = startGrab;    }, [startGrab]);
  useEffect(() => { isIdleRef.current       = isIdle;       }, [isIdle]);

  // ── pointerdown 판정 ───────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = gl.domElement;
    devLog("잡기 리스너 등록됨");

    const handleDown = (e: PointerEvent) => {
      if (!isIdleRef.current()) return;

      const mesh = outerRef.current;
      if (!mesh) return;

      const rect   = canvas.getBoundingClientRect();
      const px     = e.clientX - rect.left;
      const py     = e.clientY - rect.top;
      const radius = grabDebugStore.get().grabRadius;

      const strands  = strandDataRef.current;
      const order    = shuffleOrderRef.current;
      const beardAmt = beardAmountRef.current;
      const pulledSet = new Set(pulledIdsRef.current);

      const visCount    = Math.round(order.length * beardAmt);
      const nSamples    = Math.max(2, grabDebugStore.get().grabSamples);
      const instanceMat = new THREE.Matrix4();
      const worldPt     = new THREE.Vector3();
      const tmpNdc      = new THREE.Vector3();
      const camDir      = new THREE.Vector3();
      camera.getWorldDirection(camDir);

      let bestJ    = -1;
      let bestDist = Infinity;

      for (let j = 0; j < visCount; j++) {
        const strand = strands[order[j]];
        if (!strand || pulledSet.has(strand.id)) continue;

        mesh.getMatrixAt(j, instanceMat);

        // 뿌리가 카메라 뒤면 가닥 전체 제외
        worldPt.set(0, 0, 0).applyMatrix4(instanceMat).applyMatrix4(mesh.matrixWorld);
        if (worldPt.clone().sub(camera.position).dot(camDir) < 0) continue;

        // 가닥을 nSamples 지점으로 샘플링, 최소 거리를 대표 거리로 사용
        let strandDist = Infinity;
        for (let s = 0; s < nSamples; s++) {
          const t = s / (nSamples - 1);
          worldPt.set(0, t, 0).applyMatrix4(instanceMat).applyMatrix4(mesh.matrixWorld);

          tmpNdc.copy(worldPt).project(camera);
          if (tmpNdc.z > 1) continue;

          const sx   = (tmpNdc.x * 0.5 + 0.5) * rect.width;
          const sy   = (1 - (tmpNdc.y * 0.5 + 0.5)) * rect.height;
          const dist = Math.hypot(sx - px, sy - py);
          if (dist < strandDist) strandDist = dist;
        }

        if (strandDist < bestDist) {
          bestDist = strandDist;
          bestJ    = j;
        }
      }

      devLog(
        `pointerdown 감지, 후보 ${visCount}개, 가장 가까운 거리 ${bestDist === Infinity ? "∞" : bestDist.toFixed(1)}px`,
      );

      if (bestJ >= 0 && bestDist <= radius) {
        const { phase, triggerShake } = useGameStore.getState();
        if (phase !== "sent") {
          if (phase === "intro" || phase === "writing") triggerShake();
          return;
        }

        const strand = strands[order[bestJ]];
        devLog(`잡음: #${strand.id} (거리 ${bestDist.toFixed(1)}px)`);

        mesh.getMatrixAt(bestJ, instanceMat);
        const grabPoint = new THREE.Vector3().applyMatrix4(instanceMat).applyMatrix4(mesh.matrixWorld);

        e.preventDefault();           // 브라우저 스크롤/확대 제스처 차단
        e.stopImmediatePropagation();
        startGrabRef.current(strand.id, grabPoint, e.pointerId, e.clientX, e.clientY);
      }
    };

    // capture 단계로 등록: OrbitControls가 drag를 시작하지 않도록
    canvas.addEventListener("pointerdown", handleDown, { capture: true });
    return () => canvas.removeEventListener("pointerdown", handleDown, { capture: true });
  }, [gl, camera, outerRef]);

  // ── 잡기 디버그 점 (useFrame: camera·matrixWorld 접근 필요) ───────────────
  useFrame(() => {
    if (!grabDebugStore.get().show) {
      if (grabDebugStore.get().dots.length > 0) grabDebugStore.update({ dots: [] });
      return;
    }

    const mesh = outerRef.current;
    if (!mesh) { grabDebugStore.update({ dots: [] }); return; }

    const rect     = gl.domElement.getBoundingClientRect();
    const order    = shuffleOrderRef.current;
    const strands  = strandDataRef.current;
    const beardAmt = beardAmountRef.current;
    const visCount = Math.round(order.length * beardAmt);

    const nSamples    = Math.max(2, grabDebugStore.get().grabSamples);
    const pSet        = new Set(pulledIdsRef.current);
    const instanceMat = new THREE.Matrix4();
    const worldPt     = new THREE.Vector3();
    const tmpNdc      = new THREE.Vector3();
    const newDots: { x: number; y: number }[] = [];

    for (let j = 0; j < visCount; j++) {
      const sid = strands[order[j]]?.id;
      if (sid == null || pSet.has(sid)) continue;

      mesh.getMatrixAt(j, instanceMat);

      for (let s = 0; s < nSamples; s++) {
        const t = s / (nSamples - 1);
        worldPt.set(0, t, 0).applyMatrix4(instanceMat).applyMatrix4(mesh.matrixWorld);
        tmpNdc.copy(worldPt).project(camera);
        if (tmpNdc.z > 1) continue;

        newDots.push({
          x: rect.left + (tmpNdc.x * 0.5 + 0.5) * rect.width,
          y: rect.top  + (1 - (tmpNdc.y * 0.5 + 0.5)) * rect.height,
        });
      }
    }
    grabDebugStore.update({ dots: newDots });
  });
}
