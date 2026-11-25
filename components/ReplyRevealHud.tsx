"use client";
import { useRef, useMemo, useEffect } from "react";
import { Hud, OrthographicCamera } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { buildFallingStrandGeo } from "./beardGeometry";
import { useGameStore } from "@/stores/gameStore";
import { getReplyReveal, getDismissReveal, revealParams } from "@/lib/replyRevealStore";

const FLOOR_LEN_MUL   = 1.5;
const FLOOR_THICK_MUL = 0.3;
const HUD_TOP    = 0.24;
const HUD_LENGTH = 0.35;
const WAIT_MS    = 300;
const RISE_MS    = 300;

const WHITE_COL = new THREE.Color("#f4efe6");
const RED_COL   = new THREE.Color("#D40004");
const GREEN_COL = new THREE.Color("#1A8539");

function makeGlowTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0,   "rgba(255,240,180,0.9)");
  g.addColorStop(0.4, "rgba(255,200,80,0.4)");
  g.addColorStop(1,   "rgba(255,170,60,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function HudScene() {
  const { size, scene } = useThree();
  const aspect = size.width / size.height;

  useEffect(() => {
    scene.background = null;
  }, [scene]);

  const receiptThickness = useGameStore(s => s.receiptThickness);
  const receiptCurl      = useGameStore(s => s.receiptCurl);

  // ── Leva 슬라이더 ──────────────────────────────────────────────────────────
  const { centerAlpha, edgeAlpha, gradRadius, revealOffsetY } = useControls("강화 성공 연출", {
    centerAlpha:   { value: 0,     min: 0,    max: 1,   step: 0.01,  label: "가운데 불투명도" },
    edgeAlpha:     { value: 0.64,  min: 0,    max: 1,   step: 0.01,  label: "가장자리 불투명도" },
    gradRadius:    { value: 1.15,  min: 0.3,  max: 2.5, step: 0.05,  label: "그라데이션 반경"  },
    revealOffsetY: { value: 0.095, min: -0.2, max: 0.3, step: 0.005, label: "연출 전체 높이"  },
  });

  const centerAlphaRef   = useRef(centerAlpha);
  const edgeAlphaRef     = useRef(edgeAlpha);
  const gradRadiusRef    = useRef(gradRadius);
  const revealOffsetYRef = useRef(revealOffsetY);
  useEffect(() => { centerAlphaRef.current   = centerAlpha;   }, [centerAlpha]);
  useEffect(() => { edgeAlphaRef.current     = edgeAlpha;     }, [edgeAlpha]);
  useEffect(() => { gradRadiusRef.current    = gradRadius;    }, [gradRadius]);
  useEffect(() => {
    revealOffsetYRef.current = revealOffsetY;
    // HTML 글씨 위치와 동기: CSS 변수로 전달
    document.documentElement.style.setProperty(
      "--reveal-offset-y",
      `${(revealOffsetY * 100).toFixed(1)}%`,
    );
  }, [revealOffsetY]);

  // ── 원형 그라데이션 오버레이 ────────────────────────────────────────────────
  // 풀스크린 쿼드: gl_Position = NDC 좌표 직접 → 카메라 행렬 무시
  const overlayMat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.999, 1.0);
      }
    `,
    fragmentShader: `
      uniform float centerAlpha;
      uniform float edgeAlpha;
      uniform float gradRadius;
      varying vec2 vUv;
      void main() {
        vec2 c = vUv - 0.5;
        float dist = length(c) * 2.0; // 0=center, 1=top/bottom edge
        float t = clamp(dist / gradRadius, 0.0, 1.0);
        float alpha = mix(centerAlpha, edgeAlpha, t);
        gl_FragColor = vec4(0.0, 0.0, 0.0, alpha);
      }
    `,
    uniforms: {
      centerAlpha: { value: 0.0 },
      edgeAlpha:   { value: 0.0 },
      gradRadius:  { value: 1.0 },
    },
    transparent: true,
    depthWrite:  false,
    depthTest:   false,
  }), []);
  useEffect(() => () => overlayMat.dispose(), [overlayMat]);

  // PlaneGeometry(2,2): 꼭짓점 (-1,-1)~(1,1) → NDC에서 풀스크린
  const overlayGeo = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  useEffect(() => () => overlayGeo.dispose(), [overlayGeo]);

  // ── 수염 ──────────────────────────────────────────────────────────────────
  const geo = useMemo(
    () => buildFallingStrandGeo(receiptThickness, receiptCurl, FLOOR_LEN_MUL, FLOOR_THICK_MUL),
    [receiptThickness, receiptCurl],
  );
  useEffect(() => () => geo.dispose(), [geo]);

  const { strandScale, strandPosY, centerY } = useMemo(() => {
    geo.computeBoundingBox();
    const bb    = geo.boundingBox!;
    const geoH  = Math.max(bb.max.y - bb.min.y, 0.001);
    const targetH = HUD_LENGTH * 2;
    const s     = targetH / geoH;
    const cy    = 1 - HUD_TOP * 2;
    const py    = cy - targetH / 2;
    return { strandScale: s, strandPosY: py, centerY: cy };
  }, [geo]);

  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color:              WHITE_COL.clone(),
    roughness:          0.4,
    metalness:          0,
    clearcoat:          0.4,
    clearcoatRoughness: 0.3,
    transparent:        true,
    opacity:            0,
    emissive:           new THREE.Color(0, 0, 0),
    emissiveIntensity:  0,
  }), []);
  useEffect(() => () => mat.dispose(), [mat]);

  const glowTex = useMemo(makeGlowTex, []);
  useEffect(() => () => glowTex.dispose(), [glowTex]);

  const meshRef   = useRef<THREE.Mesh>(null);
  const spriteRef = useRef<THREE.Sprite>(null);
  const angleRef  = useRef(0);
  const lerpCol   = useRef(new THREE.Color(WHITE_COL));

  const posYRef  = useRef(strandPosY);
  const cyRef    = useRef(centerY);
  const scaleRef = useRef(strandScale);
  useEffect(() => { posYRef.current  = strandPosY; }, [strandPosY]);
  useEffect(() => { cyRef.current    = centerY;    }, [centerY]);
  useEffect(() => { scaleRef.current = strandScale; }, [strandScale]);

  useFrame(({ clock }, delta) => {
    const { active, startMs, color } = getReplyReveal();
    const { dismissing: isDismissing, dismissMs } = getDismissReveal();

    if (!active && !isDismissing) {
      mat.opacity = 0;
      overlayMat.uniforms.centerAlpha.value = 0;
      overlayMat.uniforms.edgeAlpha.value   = 0;
      if (spriteRef.current) {
        (spriteRef.current.material as THREE.SpriteMaterial).opacity = 0;
      }
      return;
    }

    // 페이드아웃 계수: 탭 후 300ms에 걸쳐 1→0
    const fadeFactor = isDismissing
      ? Math.max(0, 1 - (performance.now() - dismissMs) / 300)
      : 1.0;

    const elapsed   = performance.now() - startMs;
    const DYE_START = WAIT_MS + RISE_MS;

    // 오버레이 페이드인 (400ms) × 페이드아웃 계수
    const ovFade = Math.min(1, elapsed / 400);
    overlayMat.uniforms.centerAlpha.value = centerAlphaRef.current * ovFade * fadeFactor;
    overlayMat.uniforms.edgeAlpha.value   = edgeAlphaRef.current   * ovFade * fadeFactor;
    overlayMat.uniforms.gradRadius.value  = gradRadiusRef.current;

    // 수염 불투명도 (rise) × 페이드아웃 계수
    const op = elapsed < WAIT_MS ? 0
             : elapsed < WAIT_MS + RISE_MS ? (elapsed - WAIT_MS) / RISE_MS
             : 1;
    mat.opacity = op * fadeFactor;
    if (spriteRef.current) {
      (spriteRef.current.material as THREE.SpriteMaterial).opacity = op * 0.65 * fadeFactor;
    }

    // 색상 변화
    if (elapsed > DYE_START) {
      const dyeT   = Math.min(1, (elapsed - DYE_START) / revealParams.dyeMs);
      const target = color === "green" ? GREEN_COL : RED_COL;
      lerpCol.current.lerpColors(WHITE_COL, target, dyeT);
      mat.color.copy(lerpCol.current);
      mat.emissive.copy(lerpCol.current);
      mat.emissiveIntensity = dyeT * 1.8 * (1 + 0.3 * Math.sin(clock.getElapsedTime() * 4));
    } else {
      mat.color.copy(WHITE_COL);
      mat.emissive.set(0, 0, 0);
      mat.emissiveIntensity = 0;
    }

    // 위치: 아래서 올라옴 + 연출 전체 Y 오프셋
    angleRef.current += 0.8 * delta;
    const bobY = 0.03 * Math.sin(clock.getElapsedTime() * 1.3);
    // revealOffsetY 양수 = 화면 아래. 직교 카메라: 위가 양수이므로 부호 반전
    const yOff = -revealOffsetYRef.current * 2;

    let posY = posYRef.current;
    if (elapsed < WAIT_MS) {
      posY = posYRef.current - 0.3;
    } else if (elapsed < WAIT_MS + RISE_MS) {
      const t     = (elapsed - WAIT_MS) / RISE_MS;
      const eased = 1 - Math.pow(1 - t, 2);
      posY = posYRef.current - 0.3 * (1 - eased);
    }

    if (meshRef.current) {
      meshRef.current.rotation.set(0.3, angleRef.current, 0);
      meshRef.current.position.set(0, posY + bobY + yOff, 0);
      meshRef.current.scale.setScalar(scaleRef.current);
    }
    if (spriteRef.current) {
      spriteRef.current.position.set(0, cyRef.current + bobY * 0.5 + yOff, 0.5);
    }
  });

  const glowSize = HUD_LENGTH * 1.1;

  return (
    <>
      {/* 원형 그라데이션 어둡기 막 — renderOrder -1: 수염보다 먼저 렌더 */}
      <mesh geometry={overlayGeo} material={overlayMat} renderOrder={-1} />

      <OrthographicCamera
        makeDefault
        position={[0, 0, 10]}
        left={-aspect}
        right={aspect}
        top={1}
        bottom={-1}
        near={0.1}
        far={100}
      />
      <ambientLight intensity={1.2} color="#fff8f0" />
      <directionalLight position={[0.5,  1, 3]} intensity={2.5} color="#fffef8" />
      <directionalLight position={[-0.3, 0, 2]} intensity={0.7} color="#ffd0a0" />
      <mesh ref={meshRef} geometry={geo} material={mat} />
      <sprite ref={spriteRef} position={[0, centerY, 0.5]} scale={[glowSize, glowSize, 1]}>
        <spriteMaterial
          map={glowTex}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          opacity={0}
        />
      </sprite>
    </>
  );
}

export function ReplyRevealHud() {
  const phase         = useGameStore(s => s.phase);
  const myWishReplied = useGameStore(s => s.myWishReplied);
  const previewReveal = useGameStore(s => s.previewReveal);

  if (!(phase === "replied" && myWishReplied) && !previewReveal) return null;

  return (
    <Hud renderPriority={1}>
      <HudScene />
    </Hud>
  );
}
