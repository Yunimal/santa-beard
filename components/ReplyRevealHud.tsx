"use client";
import { useRef, useMemo, useEffect } from "react";
import { Hud, OrthographicCamera } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { buildFallingStrandGeo } from "./beardGeometry";
import { useGameStore } from "@/stores/gameStore";
import { getReplyReveal, revealParams } from "@/lib/replyRevealStore";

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

  // drei Hud(renderPriority=2)는 색상 버퍼를 지우지 않지만, 명시적으로 보장
  useEffect(() => {
    scene.background = null;
  }, [scene]);
  const aspect = size.width / size.height;

  const receiptThickness = useGameStore(s => s.receiptThickness);
  const receiptCurl      = useGameStore(s => s.receiptCurl);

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
  useEffect(() => { posYRef.current  = strandPosY;   }, [strandPosY]);
  useEffect(() => { cyRef.current    = centerY;      }, [centerY]);
  useEffect(() => { scaleRef.current = strandScale;  }, [strandScale]);

  useFrame(({ clock }, delta) => {
    const { active, startMs, color } = getReplyReveal();

    if (!active) {
      mat.opacity = 0;
      if (spriteRef.current) {
        (spriteRef.current.material as THREE.SpriteMaterial).opacity = 0;
      }
      return;
    }

    const elapsed   = performance.now() - startMs;
    const DYE_START = WAIT_MS + RISE_MS;

    // ── 불투명도 (rise) ──────────────────────────────────────────────────────
    const op = elapsed < WAIT_MS ? 0
             : elapsed < WAIT_MS + RISE_MS ? (elapsed - WAIT_MS) / RISE_MS
             : 1;
    mat.opacity = op;
    if (spriteRef.current) {
      (spriteRef.current.material as THREE.SpriteMaterial).opacity = op * 0.65;
    }

    // ── 색상 변화 ───────────────────────────────────────────────────────────
    if (elapsed > DYE_START) {
      const dyeT  = Math.min(1, (elapsed - DYE_START) / revealParams.dyeMs);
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

    // ── 위치: 아래서 올라옴 ─────────────────────────────────────────────────
    angleRef.current += 0.8 * delta;
    const bobY = 0.03 * Math.sin(clock.getElapsedTime() * 1.3);

    let posY = posYRef.current;
    if (elapsed < WAIT_MS) {
      posY = posYRef.current - 0.3;
    } else if (elapsed < WAIT_MS + RISE_MS) {
      const t     = (elapsed - WAIT_MS) / RISE_MS;
      const eased = 1 - Math.pow(1 - t, 2); // ease-out quad
      posY = posYRef.current - 0.3 * (1 - eased);
    }

    if (meshRef.current) {
      meshRef.current.rotation.set(0.3, angleRef.current, 0);
      meshRef.current.position.set(0, posY + bobY, 0);
      meshRef.current.scale.setScalar(scaleRef.current);
    }
    if (spriteRef.current) {
      spriteRef.current.position.set(0, cyRef.current + bobY * 0.5, 0.5);
    }
  });

  const glowSize = HUD_LENGTH * 1.1;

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

export function ReplyRevealHud() {
  const phase         = useGameStore(s => s.phase);
  const myWishReplied = useGameStore(s => s.myWishReplied);
  const previewReveal = useGameStore(s => s.previewReveal);

  if (!(phase === "replied" && myWishReplied) && !previewReveal) return null;

  return (
    <Hud renderPriority={2}>
      <HudScene />
    </Hud>
  );
}
