"use client";
import { useMemo, useState, useEffect, useRef } from "react";
import { useGLTF, Center } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression } from "./santaExpressions";
import { SantaBrows } from "./SantaBrows";
import { SantaMouth } from "./SantaMouth";
import { SantaCheeks, type BlushUniforms } from "./SantaCheeks";
import { SantaEyes } from "./SantaEyes";
import { SantaBeard } from "./SantaBeard";
import { BeardPainter } from "./BeardPainter";

export type { Expression };

useGLTF.preload("/models/santa-head.glb");

const FACE = { x: -0.07 };

// ─── 볼터치 셰이더 조각 ──────────────────────────────────────────────────────
// 로컬 좌표(x, y) 기반 타원 마스크 + 법선 z 기반 정면 클리핑
const VARY_DECL = `
varying vec3 vLocalPos;
varying vec3 vLocalNormal;
`;
const FRAG_DECL = `
uniform float uBlushStrength;
uniform vec3  uBlushColor;
uniform vec2  uBlushCenterL;
uniform vec2  uBlushCenterR;
uniform float uBlushRadiusX;
uniform float uBlushRadiusY;
uniform float uBlushSoftness;
`;
const FRAG_INJECT = `
{
  if (uBlushStrength > 0.0) {
    float frontFace = smoothstep(0.0, 0.3, vLocalNormal.z);
    vec2 posXY = vLocalPos.xy;
    vec2 radii  = vec2(uBlushRadiusX, uBlushRadiusY);
    float distL = length((posXY - uBlushCenterL) / radii);
    float distR = length((posXY - uBlushCenterR) / radii);
    float dist  = min(distL, distR);
    float inner = 1.0 - uBlushSoftness;
    float mask  = (1.0 - smoothstep(inner, 1.0, dist)) * frontFace;
    diffuseColor.rgb = mix(diffuseColor.rgb, uBlushColor, mask * uBlushStrength);
  }
}
`;
// ────────────────────────────────────────────────────────────────────────────

export function Santa({
  expression = "idle",
  onPaintModeChange,
  onGrabChange,
  santaY = 0,
}: {
  expression?: Expression;
  onPaintModeChange?: (v: boolean) => void;
  onGrabChange?: (grabbing: boolean) => void;
  santaY?: number;
}) {
  const [paintMode, setPaintMode] = useState(false);
  const [pullExpr, setPullExpr] = useState<Expression | null>(null);
  const pullExprRef = useRef<Expression | null>(null);
  const headMoveRef = useRef<THREE.Group>(null);
  const headOffsetRef = useRef({ x: 0, y: 0 });

  useEffect(() => { onPaintModeChange?.(paintMode); }, [paintMode, onPaintModeChange]);

  // 머리 끌림 — 목표 offset으로 부드럽게 이동
  useFrame((_, dt) => {
    if (!headMoveRef.current) return;
    const h = headOffsetRef.current;
    const p = headMoveRef.current.position;
    p.x += (h.x - p.x) * Math.min(1, dt * 12);
    p.y += (h.y - p.y) * Math.min(1, dt * 12);
  });

  const handleExprChange = (e: Expression) => {
    if (e !== pullExprRef.current) {
      pullExprRef.current = e;
      setPullExpr(e === "idle" ? null : e);
    }
  };

  const { faceX } = useControls("얼굴 조정", {
    faceX: { value: FACE.x, min: -0.3, max: 0.3, step: 0.005 },
  });

  const { scene } = useGLTF("/models/santa-head.glb");

  // 셰이더 uniforms — useMemo로 한 번만 생성, SantaCheeks가 매 프레임 .value를 갱신
  const blushUniforms: BlushUniforms = useMemo(() => ({
    uBlushStrength: { value: 0 },
    uBlushColor:    { value: new THREE.Color("#ff7777") },
    uBlushCenterL:  { value: new THREE.Vector2(FACE.x - 0.21 + (-0.01), 0.30) },
    uBlushCenterR:  { value: new THREE.Vector2(FACE.x + 0.21 + 0.01,   0.30) },
    uBlushRadiusX:  { value: 0.10 },
    uBlushRadiusY:  { value: 0.065 },
    uBlushSoftness: { value: 0.5 },
  }), []);

  const head = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const old = mesh.material as THREE.MeshStandardMaterial;
      const mat = new THREE.MeshPhysicalMaterial({
        map:          old.map,
        normalMap:    old.normalMap,
        color:        old.color,
        roughness:    0.4,
        clearcoat:    0.4,
        clearcoatRoughness: 0.3,
      });

      mat.onBeforeCompile = (shader) => {
        // uniforms 주입 — 같은 객체 참조를 공유하므로 .value 갱신이 즉시 반영됨
        Object.assign(shader.uniforms, blushUniforms);

        // 버텍스: 로컬 좌표·법선을 varying으로 전달
        shader.vertexShader = VARY_DECL + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvLocalPos = position;\nvLocalNormal = normal;"
        );

        // 프래그먼트: map_fragment 직후 위치 기반 타원 마스크로 볼터치
        shader.fragmentShader = VARY_DECL + FRAG_DECL + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <map_fragment>",
          `#include <map_fragment>\n${FRAG_INJECT}`
        );
      };

      mat.customProgramCacheKey = () => "santa-blush-v3";
      mesh.material = mat;
    });
    return c;
  }, [scene, blushUniforms]);

  const eff = pullExpr ?? expression;

  return (
    <group position-y={santaY}>
      <group ref={headMoveRef}>
        <Center>
          <group scale={3}>
            <primitive object={head} />
            <SantaBrows  expression={eff} faceX={faceX} />
            <SantaMouth  expression={eff} faceX={faceX} />
            <SantaCheeks expression={eff} uniforms={blushUniforms} faceX={faceX} />
            <SantaEyes   expression={eff} faceX={faceX} />
            <SantaBeard
              faceX={faceX}
              paintMode={paintMode}
              onExpressionChange={handleExprChange}
              onGrabbing={(g) => { onGrabChange?.(g); }}
              headOffsetRef={headOffsetRef}
            />
            <BeardPainter onPaintModeChange={setPaintMode} />
          </group>
        </Center>
      </group>
    </group>
  );
}
