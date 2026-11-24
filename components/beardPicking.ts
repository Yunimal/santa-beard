import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { StrandData } from "./beardSampling";
import { grabDebugStore } from "@/stores/grabDebugStore";
import { devLog } from "@/lib/devMode";
import { useGameStore } from "@/stores/gameStore";
import {
  shakeErrorSetCanvas,
  shakeErrorRecordPointerDown,
  shakeErrorRecordPointerUp,
  shakeErrorOnPhaseChange,
  playShakeError,
} from "@/lib/shakeError";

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

  // ── 페이즈 변경 직후 쿨다운 (300ms) ─────────────────────────────────────────
  // iOS Safari는 touchend 직후 합성 mousedown → pointerdown을 레이아웃이 바뀐
  // 위치(캔버스)로 쏘는 경우가 있다. 300ms 쿨다운으로 이 이벤트를 차단.
  const pickCooldownRef = useRef(0);
  const prevPhaseRef    = useRef(useGameStore.getState().phase);
  useEffect(() => {
    const unsub = useGameStore.subscribe((state) => {
      if (state.phase !== prevPhaseRef.current) {
        prevPhaseRef.current = state.phase;
        pickCooldownRef.current = Date.now() + 300;
        shakeErrorOnPhaseChange();
        devLog(`[잡기] 페이즈 변경 → ${state.phase}, 쿨다운 300ms 시작`);
      }
    });
    return unsub;
  }, []);

  // ── pointerdown 판정 ───────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = gl.domElement;
    shakeErrorSetCanvas(canvas);
    devLog("잡기 리스너 등록됨");

    const handleDown = (e: PointerEvent) => {
      // 이 pointerdown이 시작된 순간의 페이즈를 먼저 기록
      const phaseAtDown = useGameStore.getState().phase;
      // 가드 판정에 쓸 pointerdown 정보를 기록 (모든 가드 이전에)
      shakeErrorRecordPointerDown(e, phaseAtDown);
      const cooldownLeft = Math.round(pickCooldownRef.current - Date.now());
      const targetTag = (e.target as Element)?.tagName ?? "?";
      const isCanvas = e.target === canvas;

      // 모든 진입 이벤트 로깅 (디버그)
      devLog(
        `[잡기 진입] type:pointerdown target:${targetTag} isCanvas:${isCanvas}` +
        ` phase:${phaseAtDown} cooldown:${cooldownLeft}ms pointer:${e.pointerId}`,
      );

      // 1. 캔버스 위에서 직접 시작된 터치만 처리 (버튼·오버레이 터치 무시)
      if (!isCanvas) return;
      // 2. 페이즈 전환 직후 쿨다운 (iOS 합성 ghost pointerdown 차단)
      if (Date.now() < pickCooldownRef.current) {
        devLog(`[잡기] 쿨다운 중 무시 (남은 ${cooldownLeft}ms)`);
        return;
      }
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
        `[잡기] 후보 ${visCount}개, 최소 거리 ${bestDist === Infinity ? "∞" : bestDist.toFixed(1)}px (반경 ${radius}px)`,
      );

      if (bestJ >= 0 && bestDist <= radius) {
        const { phase } = useGameStore.getState();
        if (phase !== "sent") {
          if (phase === "intro" || phase === "writing") {
            playShakeError("소원/입장 편지 있는데 수염 먼저 터치");
          }
          return;
        }

        const strand = strands[order[bestJ]];
        devLog(`[잡기] 잡음: #${strand.id} (거리 ${bestDist.toFixed(1)}px)`);

        mesh.getMatrixAt(bestJ, instanceMat);
        const grabPoint = new THREE.Vector3().applyMatrix4(instanceMat).applyMatrix4(mesh.matrixWorld);

        e.preventDefault();
        e.stopImmediatePropagation();
        startGrabRef.current(strand.id, grabPoint, e.pointerId, e.clientX, e.clientY);
      }
    };

    const handleUp = () => shakeErrorRecordPointerUp();

    // capture 단계로 등록: OrbitControls가 drag를 시작하지 않도록
    canvas.addEventListener("pointerdown", handleDown, { capture: true });
    // document 레벨 pointerup: 오버레이 위에서 손가락을 뗄 때도 카운트
    document.addEventListener("pointerup", handleUp);
    return () => {
      canvas.removeEventListener("pointerdown", handleDown, { capture: true });
      document.removeEventListener("pointerup", handleUp);
    };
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
