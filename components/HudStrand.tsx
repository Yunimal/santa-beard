"use client";
import { useRef, useMemo, useEffect, useState } from "react";
import { Hud, OrthographicCamera } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { buildFallingStrandGeo } from "./beardGeometry";
import { useGameStore } from "@/stores/gameStore";
import { isDevMode } from "@/lib/devMode";

const FLOOR_LEN_MUL   = 1.5;
const FLOOR_THICK_MUL = 0.3;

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

function HudScene({
  geo, fadeIn, hudTop, hudLength,
}: {
  geo: THREE.BufferGeometry;
  fadeIn: boolean;
  hudTop: number;
  hudLength: number;
}) {
  const { size } = useThree();
  const aspect = size.width / size.height;

  // 정규화 좌표계: top=1, bottom=-1, left=-aspect, right=aspect
  // 1단위 = 뷰포트 높이의 50%
  const { strandScale, strandPosY, centerY } = useMemo(() => {
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const geoH = Math.max(bb.max.y - bb.min.y, 0.001);
    const targetH = hudLength * 2;       // 정규화 단위 높이
    const s  = targetH / geoH;
    const cy = 1 - hudTop * 2;           // 수염 중심 y
    const py = cy - targetH / 2;         // 수염 하단 y
    return { strandScale: s, strandPosY: py, centerY: cy };
  }, [geo, hudTop, hudLength]);

  const meshRef    = useRef<THREE.Mesh>(null);
  const spriteRef  = useRef<THREE.Sprite>(null);
  const angleRef   = useRef(0);
  const opRef      = useRef(0);
  const posYRef    = useRef(strandPosY);
  const centerYRef = useRef(centerY);
  const scaleRef   = useRef(strandScale);
  useEffect(() => { posYRef.current    = strandPosY;   }, [strandPosY]);
  useEffect(() => { centerYRef.current = centerY;      }, [centerY]);
  useEffect(() => { scaleRef.current   = strandScale;  }, [strandScale]);

  const mat = useMemo(() => new THREE.MeshPhysicalMaterial({
    color: "#f4efe6", roughness: 0.4, metalness: 0,
    clearcoat: 0.4, clearcoatRoughness: 0.3,
    transparent: true, opacity: 0,
  }), []);
  useEffect(() => () => mat.dispose(), [mat]);

  const glowTex = useMemo(makeGlowTex, []);
  useEffect(() => () => glowTex.dispose(), [glowTex]);

  useFrame(({ clock }, delta) => {
    // 페이드 인/아웃
    const target = fadeIn ? 1 : 0;
    opRef.current += (target - opRef.current) * Math.min(1, delta / 0.25);
    const op = opRef.current;
    mat.opacity = op;
    if (spriteRef.current) {
      (spriteRef.current.material as THREE.SpriteMaterial).opacity = op * 0.65;
    }

    // 회전 + 둥둥
    angleRef.current += 0.8 * delta;
    const bobY = 0.03 * Math.sin(clock.getElapsedTime() * 1.3);
    if (meshRef.current) {
      meshRef.current.rotation.set(0.3, angleRef.current, 0);
      meshRef.current.position.set(0, posYRef.current + bobY, 0);
      meshRef.current.scale.setScalar(scaleRef.current);
    }
    if (spriteRef.current) {
      spriteRef.current.position.set(0, centerYRef.current + bobY * 0.5, 0.5);
    }
  });

  const glowSize = hudLength * 1.1;

  return (
    <>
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

export function HudStrand() {
  const phase            = useGameStore((s) => s.phase);
  const receiptThickness = useGameStore((s) => s.receiptThickness);
  const receiptCurl      = useGameStore((s) => s.receiptCurl);
  const receiptReady     = useGameStore((s) => s.receiptReady);

  const { hudTop, hudLength } = useControls("수염 영수증", {
    hudTop:    { value: 0.24, min: 0.00, max: 0.60, step: 0.01, label: "세로 위치 (위에서 비율)" },
    hudLength: { value: 0.35, min: 0.10, max: 0.70, step: 0.01, label: "길이 (화면 높이 비율)" },
  });

  const [mounted, setMounted] = useState(false);
  const [fadeIn,  setFadeIn]  = useState(false);
  const mountTimeRef = useRef(0);

  useEffect(() => {
    if (!mounted) return;
    mountTimeRef.current = performance.now();
    if (isDevMode()) console.log('[타이밍] 영수증 HUD 마운트');
    return () => {
      if (isDevMode()) {
        const ms = (performance.now() - mountTimeRef.current).toFixed(0);
        console.log(`[타이밍] 영수증 HUD 언마운트 (${ms}ms 후)`);
      }
    };
  }, [mounted]);

  useEffect(() => {
    if (phase === "receipt") {
      // 서버값 또는 뽑기값이 고정될 때까지 대기
      if (!receiptReady) return;
      setMounted(true);
      setFadeIn(true);
    } else if (phase === "floor" || phase === "intro") {
      setFadeIn(false);
      const t = setTimeout(() => setMounted(false), 450);
      return () => clearTimeout(t);
    }
  }, [phase, receiptReady]);

  const geo = useMemo(
    () => buildFallingStrandGeo(receiptThickness, receiptCurl, FLOOR_LEN_MUL, FLOOR_THICK_MUL),
    [receiptThickness, receiptCurl],
  );
  useEffect(() => () => geo.dispose(), [geo]);

  if (!mounted) return null;

  return (
    <Hud renderPriority={1}>
      <HudScene
        geo={geo}
        fadeIn={fadeIn}
        hudTop={hudTop}
        hudLength={hudLength}
      />
    </Hud>
  );
}
