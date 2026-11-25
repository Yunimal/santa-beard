"use client";
import { useMemo, useRef, useEffect, useState, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls, folder } from "leva";
import * as THREE from "three";
import type { StrandData } from "./beardSampling";
import { buildStrandGeo, buildTaperedTube, buildFallingStrandGeo } from "./beardGeometry";
import { overlayStore } from "@/stores/overlayStore";
import { useGameStore } from "@/stores/gameStore";
import { playThud } from "@/lib/sfxAudio";
import { timing, isDevMode } from "@/lib/devMode";

function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

const MOUTH_Y   = 0.24;
const MOUTH_CR  = 0.0147;
const MOUTH_BOT = MOUTH_Y - 0.030 - MOUTH_CR;
const MUST_Z    = 0.313;
const MAX_INST  = 4000;

type BeardStrandsProps = {
  strandData:   StrandData[];
  shuffleOrder: number[];
  pulledIds:    number[];
  beardAmount:  number;
  showRoots:    boolean;
  outerRef:     RefObject<THREE.InstancedMesh | null>;
  faceX:        number;
};

export function BeardStrands({
  strandData, shuffleOrder, pulledIds,
  beardAmount, showRoots, outerRef, faceX,
}: BeardStrandsProps) {

  const {
    rootR, tipR, strandCurve,
    gravityMix, wobbleAmount,
    innerLenR, midLenR, outerLenR,
    innerSurfOff, midSurfOff, outerSurfOff,
    innerGravF, midGravF, outerGravF,
    mustY, mustSpreadX, mustMidR, mustEndR, mustCurlY,
  } = useControls("수염 가닥", {
    rootR:       { value: 0.010, min: 0.004, max: 0.030, step: 0.001, label: "뿌리 굵기" },
    tipR:        { value: 0.000, min: 0.000, max: 0.010, step: 0.001, label: "끝 굵기" },
    strandCurve: { value: 0.03,  min: 0, max: 0.20,  step: 0.005, label: "가닥 휨" },
    gravityMix:  { value: 1.00,  min: 0, max: 1,     step: 0.05,  label: "중력 혼합" },
    wobbleAmount:{ value: 0.00,  min: 0, max: 0.25,  step: 0.01,  label: "방향 흔들림" },
    "3층 구조": folder({
      innerLenR:    { value: 0.54, min: 0.1, max: 1.0,  step: 0.02, label: "안쪽 길이 비율" },
      midLenR:      { value: 0.40, min: 0.1, max: 1.2,  step: 0.02, label: "가운데 길이 비율" },
      outerLenR:    { value: 0.86, min: 0.5, max: 1.50, step: 0.02, label: "바깥 길이 비율" },
      innerSurfOff: { value:  0.000, min: -0.025, max: 0.010, step: 0.001, label: "안쪽 오프셋 (음=파묻힘)" },
      midSurfOff:   { value:  0.010, min: -0.010, max: 0.040, step: 0.001, label: "가운데 오프셋" },
      outerSurfOff: { value:  0.020, min:  0.000, max: 0.080, step: 0.002, label: "바깥 오프셋" },
      innerGravF:   { value: 0.70, min: 0, max: 1.5, step: 0.05, label: "안쪽 중력 배율" },
      midGravF:     { value: 0.65, min: 0, max: 1.5, step: 0.05, label: "가운데 중력 배율" },
      outerGravF:   { value: 0.65, min: 0, max: 1.5, step: 0.05, label: "바깥 중력 배율" },
    }, { collapsed: true }),
    콧수염: folder({
      mustY:       { value: MOUTH_BOT + MOUTH_CR - 0.004, min: 0.20, max: 0.35, step: 0.002, label: "높이" },
      mustSpreadX: { value: 0.085, min: 0.03, max: 0.18, step: 0.005, label: "좌우 길이" },
      mustMidR:    { value: 0.028, min: 0.01, max: 0.06, step: 0.002, label: "가운데 두께" },
      mustEndR:    { value: 0.009, min: 0.002, max: 0.025, step: 0.001, label: "끝 두께" },
      mustCurlY:   { value: 0.022, min: 0, max: 0.08, step: 0.002, label: "끝 말림" },
    }, { collapsed: true }),
  });

  const { tipFollowRatio, popSpeed, springK, springDamp } = useControls("수염 뽑기", {
    "프록시 효과": folder({
      tipFollowRatio: { value: 0.60, min: 0,  max: 1,   step: 0.05, label: "끝 따라오는 정도" },
      popSpeed:       { value: 1.5,  min: 0.5, max: 6,   step: 0.1,  label: "튕기는 힘" },
      springK:        { value: 150,  min: 10,  max: 500, step: 10,   label: "탄성 강도" },
      springDamp:     { value: 10,   min: 1,   max: 40,  step: 1,    label: "탄성 감쇠" },
    }, { collapsed: true }),
  });

  const { floorLenMul, floorThickMul } = useControls("바닥 수염", {
    floorLenMul:   { value: 1.5, min: 0.5, max: 4.0, step: 0.05, label: "길이 배율" },
    floorThickMul: { value: 0.3, min: 0.1, max: 2.0, step: 0.05, label: "굵기 배율" },
  });

  const mat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: "#f4efe6", roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
    }),
    [],
  );

  // 프록시 전용 소재 (floating 페이드 아웃용, transparent 지원)
  const proxyMat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: "#f4efe6", roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
      transparent: true, opacity: 1,
    }),
    [],
  );
  useEffect(() => () => proxyMat.dispose(), [proxyMat]);

  // ── 프록시 애니메이션 refs ────────────────────────────────────────────────
  const proxyMeshRef    = useRef<THREE.Mesh>(null);
  const proxyPhaseRef   = useRef<"hidden" | "grabbing" | "releasing" | "popping" | "floating" | "dropping">("hidden");

  const proxyOrigPos    = useRef(new THREE.Vector3());
  const proxyOrigDir    = useRef(new THREE.Vector3(0, 1, 0));
  const proxyOrigSX     = useRef(1.0);
  const proxyOrigSY     = useRef(1.0);
  const proxyOrigSZ     = useRef(1.0);

  const proxyCurDir     = useRef(new THREE.Vector3(0, 1, 0));
  const proxyCurSY      = useRef(1.0);
  const proxyDirVel     = useRef(new THREE.Vector3());
  const proxySYVel      = useRef(0.0);
  const releaseTimer    = useRef(0.0);

  const popWorldPos     = useRef(new THREE.Vector3());
  const popVel          = useRef(new THREE.Vector3());
  const popAxis         = useRef(new THREE.Vector3(1, 0, 0));
  const popAngle        = useRef(0.0);
  const popBaseQuat     = useRef(new THREE.Quaternion());
  const popTimer        = useRef(0.0);

  // floating refs
  const floatStartPos    = useRef(new THREE.Vector3());
  const floatTargetRef   = useRef(new THREE.Vector3());
  const floatProgressRef = useRef(0.0);
  const floatAngleRef    = useRef(0.0);
  const floatCurrentQuat = useRef(new THREE.Quaternion());

  // dropping refs
  const dropPosRef      = useRef(new THREE.Vector3());
  const dropVelRef      = useRef(new THREE.Vector3());
  const dropAngleRef    = useRef(0.0);
  const dropAxisRef     = useRef(new THREE.Vector3(0.5, 0.7, 0.5).normalize());
  const dropBaseQuatRef = useRef(new THREE.Quaternion());
  const dropBouncedRef  = useRef(false);
  const dropTimerRef    = useRef(0.0);

  // glow sprite ref
  const glowRef = useRef<THREE.Sprite>(null);

  const proxyOpacityRef = useRef(1.0);

  const tmpV3  = useMemo(() => new THREE.Vector3(), []);
  const tmpV3b = useMemo(() => new THREE.Vector3(), []);
  const tmpV3c = useMemo(() => new THREE.Vector3(), []);
  const tmpQ   = useMemo(() => new THREE.Quaternion(), []);
  const tmpS   = useMemo(() => new THREE.Vector3(), []);
  const UP     = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  const tmpEuler    = useMemo(() => new THREE.Euler(), []);
  const glowTexture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 128; canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0,    "rgba(255,240,180,0.9)");
    grad.addColorStop(0.4,  "rgba(255,200,80,0.4)");
    grad.addColorStop(1,    "rgba(255,170,60,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }, []);
  useEffect(() => () => glowTexture.dispose(), [glowTexture]);

  // 낙하 → 착지 연출
  const fallingGeoRef  = useRef<THREE.BufferGeometry | null>(null);
  const popBounced     = useRef(false);
  const floorLocalYRef = useRef(-0.25);
  const invParentMat   = useMemo(() => new THREE.Matrix4(), []);
  const floorPoint     = useMemo(() => new THREE.Vector3(), []);

  interface FallenStrand {
    id: number;
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    geo: THREE.BufferGeometry;
  }
  const [fallenStrands, setFallenStrands] = useState<FallenStrand[]>([]);

  // leva → ref (subscription closure에서 접근)
  const tipFollowRef    = useRef(tipFollowRatio);
  const popSpeedRef     = useRef(popSpeed);
  const springKRef      = useRef(springK);
  const springDRef      = useRef(springDamp);
  const floorLenMulRef  = useRef(floorLenMul);
  const floorThickMulRef = useRef(floorThickMul);
  useEffect(() => { tipFollowRef.current    = tipFollowRatio; }, [tipFollowRatio]);
  useEffect(() => { popSpeedRef.current     = popSpeed; },        [popSpeed]);
  useEffect(() => { springKRef.current      = springK; },         [springK]);
  useEffect(() => { springDRef.current      = springDamp; },      [springDamp]);
  useEffect(() => { floorLenMulRef.current  = floorLenMul; },     [floorLenMul]);
  useEffect(() => { floorThickMulRef.current = floorThickMul; },  [floorThickMul]);

  // "floor" phase 진입 시 floating → dropping 전환
  const gamePhase = useGameStore(s => s.phase);
  useEffect(() => {
    if (gamePhase === "floor" && proxyPhaseRef.current === "floating") {
      proxyOpacityRef.current = 1.0;
      proxyMat.opacity = 1.0;
      dropPosRef.current.copy(floatTargetRef.current);
      dropVelRef.current.set((Math.random() - 0.5) * 0.3, 0.1, (Math.random() - 0.5) * 0.3);
      dropBouncedRef.current = false;
      dropTimerRef.current = 0;
      dropBaseQuatRef.current.copy(floatCurrentQuat.current);
      dropAngleRef.current = floatAngleRef.current;
      proxyPhaseRef.current = "dropping";
      if (glowRef.current) glowRef.current.visible = false;
    }
  }, [gamePhase]);

  // shuffleOrder 역매핑
  const idToShuffleIdxRef = useRef(new Map<number, number>());
  useEffect(() => {
    const m = new Map<number, number>();
    shuffleOrder.forEach((id, i) => m.set(id, i));
    idToShuffleIdxRef.current = m;
  }, [shuffleOrder]);

  const outerMatsRef = useRef<THREE.Matrix4[]>([]);

  // 잡고 있는 가닥 ID → useEffect에서 instance matrix를 숨김
  const [grabStrandId, setGrabStrandId] = useState(-1);
  const prevPullStateRef = useRef("idle");
  useEffect(() => {
    return overlayStore.subscribe(() => {
      const st   = overlayStore.get();
      const prev = prevPullStateRef.current;
      prevPullStateRef.current = st.pullState;

      if (prev !== "grabbing" && st.pullState === "grabbing") {
        const si = idToShuffleIdxRef.current.get(st.pullStrandId);
        if (si !== undefined && outerMatsRef.current[si]) {
          outerMatsRef.current[si].decompose(proxyOrigPos.current, tmpQ, tmpS);
          proxyOrigSX.current = tmpS.x;
          proxyOrigSY.current = tmpS.y;
          proxyOrigSZ.current = tmpS.z;
          proxyOrigDir.current.set(0, 1, 0).applyQuaternion(tmpQ);
          proxyCurDir.current.copy(proxyOrigDir.current);
          proxyCurSY.current = tmpS.y;
        }
        proxyPhaseRef.current = "grabbing";
        setGrabStrandId(st.pullStrandId);

      } else if (prev === "grabbing" && st.pullState === "idle") {
        if (st.pullEndReason === "released") {
          proxyPhaseRef.current = "releasing";
          proxyDirVel.current.set(0, 0, 0);
          proxySYVel.current = 0;
          releaseTimer.current = 0;
        } else if (st.pullEndReason === "popped") {
          // 서버에서 받은 값 사용, 아직 없으면 랜덤 대체
          const { wishId, strandThickness: serverThick, strandCurl: serverCurl } = useGameStore.getState();
          const thickness = wishId !== null ? serverThick : Math.random();
          const curl      = wishId !== null ? serverCurl  : Math.random();
          const newGeo    = buildFallingStrandGeo(thickness, curl, floorLenMulRef.current, floorThickMulRef.current);
          fallingGeoRef.current = newGeo;
          if (proxyMeshRef.current) proxyMeshRef.current.geometry = newGeo;
          popBounced.current = false;
          proxyOpacityRef.current = 1.0;
          proxyMat.opacity = 1.0;
          // 영수증·HUD 수염이 항상 이번 뽑기 값을 쓰도록 고정
          useGameStore.getState().setReceiptStrand(thickness, curl);
          if (wishId === null) useGameStore.getState().setStrandProps(thickness, curl);

          floatProgressRef.current = 0;
          proxyPhaseRef.current = "popping";
          popWorldPos.current.copy(proxyOrigPos.current);
          popVel.current
            .set(st.pullPopDir[0], st.pullPopDir[1], st.pullPopDir[2])
            .multiplyScalar(popSpeedRef.current);
          tmpQ.setFromUnitVectors(UP, proxyCurDir.current);
          popBaseQuat.current.copy(tmpQ);
          const seed = Date.now() % 1000;
          popAxis.current.set(
            Math.sin(seed * 1.3) * 0.6 + 0.4,
            Math.cos(seed * 0.7),
            Math.sin(seed * 2.1) * 0.3,
          ).normalize();
          popAngle.current = 0;
          popTimer.current = 0;
        }
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── 3가지 가닥 지오메트리 ────────────────────────────────────────────────
  const strandGeoInner = useMemo(
    () => buildStrandGeo(rootR * 0.85, tipR, 4, 4, strandCurve * 0.1),
    [rootR, tipR, strandCurve],
  );
  const strandGeoMid = useMemo(
    () => buildStrandGeo(rootR, tipR, 5, 5, strandCurve * 0.5),
    [rootR, tipR, strandCurve],
  );
  const strandGeoOuter = useMemo(
    () => buildStrandGeo(rootR * 1.1, tipR, 6, 6, strandCurve),
    [rootR, tipR, strandCurve],
  );

  // ── 3층 매트릭스 ──────────────────────────────────────────────────────────
  const { innerMats, midMats, outerMats } = useMemo(() => {
    const up   = new THREE.Vector3(0, 1, 0);
    const down = new THREE.Vector3(0, -1, 0);
    const inner: THREE.Matrix4[] = [];
    const mid:   THREE.Matrix4[] = [];
    const outer: THREE.Matrix4[] = [];

    for (const si of shuffleOrder) {
      const s = strandData[si];

      const wobble = s.tgX.clone()
        .multiplyScalar(s.wbX * wobbleAmount)
        .addScaledVector(s.tgY, s.wbY * wobbleAmount);

      const makeMatrix = (surfOff: number, gravF: number, lenR: number): THREE.Matrix4 => {
        const gm  = Math.min(gravityMix * gravF, 1.0);
        const dir = s.nrm.clone()
          .multiplyScalar(1 - gm)
          .addScaledVector(down, gm)
          .add(wobble)
          .normalize();
        const pos = s.root.clone().addScaledVector(s.nrm, surfOff);
        const q   = new THREE.Quaternion().setFromUnitVectors(up, dir);
        return new THREE.Matrix4().compose(pos, q, new THREE.Vector3(1, s.len * lenR, 1));
      };

      inner.push(makeMatrix(innerSurfOff, innerGravF, innerLenR));
      mid.push(  makeMatrix(midSurfOff,   midGravF,   midLenR));
      outer.push(makeMatrix(outerSurfOff, outerGravF, outerLenR));
    }
    return { innerMats: inner, midMats: mid, outerMats: outer };
  }, [
    strandData, shuffleOrder,
    gravityMix, wobbleAmount,
    innerLenR, midLenR, outerLenR,
    innerSurfOff, midSurfOff, outerSurfOff,
    innerGravF, midGravF, outerGravF,
  ]);

  useEffect(() => { outerMatsRef.current = outerMats; }, [outerMats]);

  // 리셋 시 낙하 연출 초기화
  const mountKey = useGameStore((s) => s.mountKey);
  useEffect(() => {
    setFallenStrands(prev => { prev.forEach(s => s.geo.dispose()); return []; });
    if (fallingGeoRef.current) { fallingGeoRef.current.dispose(); fallingGeoRef.current = null; }
    proxyPhaseRef.current = "hidden";
    popBounced.current = false;
    floatProgressRef.current = 0;
    proxyOpacityRef.current = 1.0;
    proxyMat.opacity = 1.0;
    if (glowRef.current) glowRef.current.visible = false;
    if (proxyMeshRef.current) {
      proxyMeshRef.current.visible = false;
      proxyMeshRef.current.geometry = strandGeoOuter;
    }
    setGrabStrandId(-1);
  }, [mountKey, strandGeoOuter]);

  // ── InstancedMesh 업데이트 ────────────────────────────────────────────────
  const innerRef = useRef<THREE.InstancedMesh>(null);
  const midRef   = useRef<THREE.InstancedMesh>(null);
  const ZERO     = useMemo(() => new THREE.Matrix4().scale(new THREE.Vector3()), []);

  useEffect(() => {
    const visStrands = Math.round(shuffleOrder.length * beardAmount);
    const pulledSet  = new Set(pulledIds);

    const updateMesh = (mesh: THREE.InstancedMesh | null, mats: THREE.Matrix4[]) => {
      if (!mesh || mats.length === 0) return;
      if (showRoots) { mesh.count = 0; return; }
      for (let i = 0; i < mats.length; i++) {
        const sid  = strandData[shuffleOrder[i]]?.id ?? -1;
        const hide = pulledSet.has(sid) || sid === grabStrandId;
        mesh.setMatrixAt(i, hide ? ZERO : mats[i]);
      }
      mesh.count = Math.min(visStrands, mats.length);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.computeBoundingBox();
    };

    updateMesh(innerRef.current, innerMats);
    updateMesh(midRef.current,   midMats);
    updateMesh(outerRef.current, outerMats);
  }, [innerMats, midMats, outerMats, shuffleOrder, strandData, beardAmount, pulledIds, ZERO, showRoots, outerRef, grabStrandId]);

  // ── 디버그 뿌리 ───────────────────────────────────────────────────────────
  const debugGeo = useMemo(() => new THREE.SphereGeometry(0.008, 4, 4), []);
  const debugMat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ff2222" }), []);
  const debugRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = debugRef.current;
    if (!mesh) return;
    if (!showRoots || strandData.length === 0) { mesh.count = 0; return; }
    const id = new THREE.Matrix4();
    for (let i = 0; i < strandData.length; i++) {
      id.setPosition(strandData[i].root);
      mesh.setMatrixAt(i, id);
    }
    mesh.count = strandData.length;
    mesh.instanceMatrix.needsUpdate = true;
  }, [strandData, showRoots]);

  // ── 콧수염 ───────────────────────────────────────────────────────────────
  const mustScale = Math.min(1, Math.max(0, beardAmount / 0.2));

  const mustGeoL = useMemo(() => {
    const pts = [
      new THREE.Vector3(0,                    0,         0),
      new THREE.Vector3(-mustSpreadX * 0.4,  -0.003,    -0.003),
      new THREE.Vector3(-mustSpreadX * 0.78, -0.010,    -0.012),
      new THREE.Vector3(-mustSpreadX,         mustCurlY, -0.018),
    ];
    return buildTaperedTube(new THREE.CatmullRomCurve3(pts), 24, 8, mustEndR, mustMidR);
  }, [mustSpreadX, mustMidR, mustEndR, mustCurlY]);

  const mustGeoR = useMemo(() => {
    const pts = [
      new THREE.Vector3(0,                   0,         0),
      new THREE.Vector3(mustSpreadX * 0.4,  -0.003,    -0.003),
      new THREE.Vector3(mustSpreadX * 0.78, -0.010,    -0.012),
      new THREE.Vector3(mustSpreadX,         mustCurlY, -0.018),
    ];
    return buildTaperedTube(new THREE.CatmullRomCurve3(pts), 24, 8, mustEndR, mustMidR);
  }, [mustSpreadX, mustMidR, mustEndR, mustCurlY]);

  // ── 프록시 애니메이션 ─────────────────────────────────────────────────────
  useFrame(({ camera, clock }, delta) => {
    const mesh  = proxyMeshRef.current;
    if (!mesh) return;
    const phase = proxyPhaseRef.current;

    // 바닥 Y (월드 y=-2.2 → 부모 로컬 좌표 변환)
    if (mesh.parent) {
      invParentMat.copy(mesh.parent.matrixWorld).invert();
      floorPoint.set(0, -2.2, 0).applyMatrix4(invParentMat);
      floorLocalYRef.current = floorPoint.y;
    }

    if (phase === "hidden") {
      if (mesh.visible) mesh.visible = false;
      return;
    }

    // floating: HUD가 대신 표시, 3D 프록시 페이드 아웃
    if (phase === "floating") {
      if (proxyOpacityRef.current > 0) {
        proxyOpacityRef.current = Math.max(0, proxyOpacityRef.current - delta / 0.3);
        proxyMat.opacity = proxyOpacityRef.current;
        if (glowRef.current) {
          (glowRef.current.material as THREE.SpriteMaterial).opacity = proxyOpacityRef.current * 0.75;
        }
        if (proxyOpacityRef.current <= 0 && mesh.visible) {
          mesh.visible = false;
          if (glowRef.current) glowRef.current.visible = false;
        }
      }
      return;
    }

    mesh.matrixAutoUpdate = false;
    if (!mesh.visible) mesh.visible = true;

    if (phase === "grabbing") {
      const st = overlayStore.get();
      const fp = st.pullFingerPos;        // GLB 로컬 현재 손가락
      const gs = st.pullGrabStartLocal;   // GLB 로컬 잡은 순간 손가락

      // drag (GLB 로컬)
      tmpV3.set(fp[0] - gs[0], fp[1] - gs[1], fp[2] - gs[2]);

      // origTip = root + origDir * origLen
      tmpV3b.copy(proxyOrigDir.current).multiplyScalar(proxyOrigSY.current).add(proxyOrigPos.current);

      // newTip = origTip + drag * tipFollow
      tmpV3c.copy(tmpV3b).addScaledVector(tmpV3, tipFollowRef.current);

      // 뿌리 → newTip 방향·길이
      const dirVec = tmpV3.copy(tmpV3c).sub(proxyOrigPos.current);
      const newLen = dirVec.length();
      if (newLen < 1e-4) return;
      dirVec.normalize();

      tmpQ.setFromUnitVectors(UP, dirVec);
      mesh.matrix.compose(
        proxyOrigPos.current, tmpQ,
        tmpS.set(proxyOrigSX.current, newLen, proxyOrigSZ.current),
      );
      proxyCurDir.current.copy(dirVec);
      proxyCurSY.current = newLen;

    } else if (phase === "releasing") {
      releaseTimer.current += delta;
      const kF = springKRef.current * delta;
      const dF = springDRef.current * delta;

      tmpV3.copy(proxyOrigDir.current).sub(proxyCurDir.current);
      proxyDirVel.current.addScaledVector(tmpV3, kF).multiplyScalar(1 - dF);
      proxyCurDir.current.addScaledVector(proxyDirVel.current, delta).normalize();

      const dSY = proxyOrigSY.current - proxyCurSY.current;
      proxySYVel.current = (proxySYVel.current + dSY * kF) * (1 - dF);
      proxyCurSY.current += proxySYVel.current * delta;

      tmpQ.setFromUnitVectors(UP, proxyCurDir.current);
      mesh.matrix.compose(
        proxyOrigPos.current, tmpQ,
        tmpS.set(proxyOrigSX.current, proxyCurSY.current, proxyOrigSZ.current),
      );

      const dirErr   = tmpV3.copy(proxyOrigDir.current).sub(proxyCurDir.current).length();
      const scaleErr = Math.abs(proxyOrigSY.current - proxyCurSY.current);
      if ((dirErr < 0.01 && scaleErr < 0.001 && releaseTimer.current > 0.4) || releaseTimer.current > 3.0) {
        proxyPhaseRef.current = "hidden";
        mesh.visible = false;
        setGrabStrandId(-1);
      }

    } else if (phase === "popping") {
      popTimer.current += delta;

      if (popTimer.current < 0.4) {
        // 1단계: 초기 튕김 물리
        popAngle.current += 7.0 * delta;
        tmpQ.setFromAxisAngle(popAxis.current, popAngle.current).multiply(popBaseQuat.current);
        popVel.current.y -= 2.5 * delta;
        popWorldPos.current.addScaledVector(popVel.current, delta);
        mesh.matrix.compose(popWorldPos.current, tmpQ, tmpS.set(1, 1, 1));
      } else {
        // 2단계: 카메라 앞으로 날아오기 (easeOut)
        if (floatProgressRef.current === 0) {
          floatStartPos.current.copy(popWorldPos.current);
        }
        floatProgressRef.current = Math.min(1, floatProgressRef.current + delta / 0.7);
        const e = easeOut(floatProgressRef.current);

        // 카메라 월드 앞 위치 계산 → 부모 로컬 변환
        if (mesh.parent) {
          invParentMat.copy(mesh.parent.matrixWorld).invert();
          camera.getWorldDirection(tmpV3);
          tmpV3c
            .copy(camera.position)
            .addScaledVector(tmpV3, 1.3)
            .addScaledVector(camera.up, 0.5);
          floatTargetRef.current.copy(tmpV3c).applyMatrix4(invParentMat);
        }

        tmpV3b.lerpVectors(floatStartPos.current, floatTargetRef.current, e);
        popAngle.current += 3.0 * delta;
        tmpQ.setFromAxisAngle(popAxis.current, popAngle.current).multiply(popBaseQuat.current);
        const sc = 1 + e * 0.5;
        mesh.matrix.compose(tmpV3b, tmpQ, tmpS.set(sc, sc, sc));

        if (floatProgressRef.current >= 1.0) {
          floatAngleRef.current = popAngle.current;
          floatCurrentQuat.current.copy(tmpQ);
          proxyPhaseRef.current = "floating";
          timing.mark("strand 애니메이션 완료 (advanceToReceipt)");
          useGameStore.getState().advanceToReceipt();
          // 글로우 활성화
          if (glowRef.current) {
            glowRef.current.visible = true;
            glowRef.current.position.copy(floatTargetRef.current);
          }
        }
      }

    } else if (phase === "dropping") {
      // 탭 후 바닥으로 낙하
      dropTimerRef.current += delta;
      dropAngleRef.current += 4.0 * delta;
      tmpQ.setFromAxisAngle(dropAxisRef.current, dropAngleRef.current).multiply(dropBaseQuatRef.current);

      dropVelRef.current.y -= 3.5 * delta;

      const floorY = floorLocalYRef.current;

      if (!dropBouncedRef.current && dropPosRef.current.y + dropVelRef.current.y * delta <= floorY) {
        dropPosRef.current.y = floorY;
        dropVelRef.current.set(
          dropVelRef.current.x * 0.2,
          Math.abs(dropVelRef.current.y) * 0.25,
          dropVelRef.current.z * 0.2,
        );
        dropBouncedRef.current = true;
        { const ta = performance.now(); playThud(1.0); const ms = performance.now() - ta;
          if (isDevMode()) console.log(`${ms > 16 ? '[렉]' : '[타이밍]'} 1차 착지 playThud ${ms.toFixed(1)}ms`); }
      } else if (dropBouncedRef.current && dropPosRef.current.y + dropVelRef.current.y * delta <= floorY) {
        dropPosRef.current.y = floorY;
        const tA = performance.now();
        setFallenStrands(prev => [...prev, {
          id: Date.now(),
          position: dropPosRef.current.clone(),
          quaternion: tmpQ.clone(),
          geo: fallingGeoRef.current ?? strandGeoOuter,
        }]);
        const tB = performance.now();
        useGameStore.getState().triggerLanding();
        const tC = performance.now();
        playThud(0.4);
        const tD = performance.now();
        proxyPhaseRef.current = "hidden";
        mesh.visible = false;
        setGrabStrandId(-1);
        if (isDevMode()) {
          const log = (label: string, ms: number) =>
            console.log(`${ms > 16 ? '[렉]' : '[타이밍]'} 2차 착지 ${label} ${ms.toFixed(1)}ms`);
          log('setFallenStrands', tB - tA);
          log('triggerLanding', tC - tB);
          log('playThud', tD - tC);
          log('총계', tD - tA);
        }
        return;
      } else {
        dropPosRef.current.addScaledVector(dropVelRef.current, delta);
      }

      mesh.matrix.compose(dropPosRef.current, tmpQ, tmpS.set(1.5, 1.5, 1.5));

      if (dropTimerRef.current > 8.0) {
        proxyPhaseRef.current = "hidden";
        mesh.visible = false;
        setGrabStrandId(-1);
      }
    }
  });

  // ── FPS 추적 ─────────────────────────────────────────────────────────────
  const fpsRef = useRef({ frames: 0, last: 0 });
  useFrame(({ clock }) => {
    fpsRef.current.frames++;
    const now = clock.elapsedTime;
    if (now - fpsRef.current.last >= 1.0) {
      overlayStore.update({
        fps: Math.round(fpsRef.current.frames / (now - fpsRef.current.last)),
      });
      fpsRef.current.frames = 0;
      fpsRef.current.last   = now;
    }
  });

  return (
    <group>
      <instancedMesh ref={innerRef} args={[strandGeoInner, mat, MAX_INST]} raycast={() => null} />
      <instancedMesh ref={midRef}   args={[strandGeoMid,   mat, MAX_INST]} raycast={() => null} />
      <instancedMesh ref={outerRef} args={[strandGeoOuter, mat, MAX_INST]} raycast={() => null} />
      <instancedMesh ref={debugRef} args={[debugGeo, debugMat, Math.max(1, MAX_INST)]} />
      <mesh ref={proxyMeshRef} geometry={strandGeoOuter} material={proxyMat} visible={false} matrixAutoUpdate={false} />
      <sprite ref={glowRef} visible={false} scale={[0.4, 0.4, 0.4]}>
        <spriteMaterial map={glowTexture} transparent blending={THREE.AdditiveBlending} depthWrite={false} opacity={0.75} />
      </sprite>
      {fallenStrands.map(s => (
        <mesh key={s.id} geometry={s.geo} material={mat} position={s.position} quaternion={s.quaternion} />
      ))}

      {mustScale > 0 && (
        <group position={[faceX, mustY, MUST_Z]} scale={mustScale}>
          <mesh geometry={mustGeoL} material={mat} />
          <mesh geometry={mustGeoR} material={mat} />
        </group>
      )}
    </group>
  );
}
