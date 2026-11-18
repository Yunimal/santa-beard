"use client";
import { useMemo } from "react";
import { useGLTF, Center } from "@react-three/drei";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression } from "./santaExpressions";
import { SantaBrows } from "./SantaBrows";
import { SantaMouth } from "./SantaMouth";
import { SantaCheeks, type BlushUniforms } from "./SantaCheeks";
import { SantaEyes } from "./SantaEyes";

export type { Expression };

useGLTF.preload("/models/santa-head.glb");

const FACE = { x: -0.07 };

// ─── 볼터치 셰이더 조각 ──────────────────────────────────────────────────────
// 텍스처 색의 "분홍도"(r이 g+b 평균보다 얼마나 강한지)를 마스크로 사용
const FRAG_DECL = `
uniform float uBlushStrength;
uniform float uBlushThreshold;
uniform vec3  uBlushColor;
`;
const FRAG_INJECT = `
{
  float redness = max(0.0, diffuseColor.r - (diffuseColor.g + diffuseColor.b) * 0.5);
  float mask    = smoothstep(uBlushThreshold, uBlushThreshold + 0.08, redness);
  diffuseColor.rgb = mix(diffuseColor.rgb, uBlushColor, mask * uBlushStrength);
}
`;
// ────────────────────────────────────────────────────────────────────────────

export function Santa({ expression = "idle" }: { expression?: Expression }) {
  const { faceX } = useControls("얼굴 조정", {
    faceX: { value: FACE.x, min: -0.3, max: 0.3, step: 0.005 },
  });

  const { scene } = useGLTF("/models/santa-head.glb");

  // 셰이더 uniforms — useMemo로 한 번만 생성, SantaCheeks가 매 프레임 .value를 갱신
  const blushUniforms: BlushUniforms = useMemo(() => ({
    uBlushStrength:  { value: 0.3 },
    uBlushThreshold: { value: 0.15 },
    uBlushColor:     { value: new THREE.Color("#ff7777") },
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

        // 프래그먼트: map_fragment 직후 텍스처 분홍도 기반으로 diffuseColor 물들이기
        shader.fragmentShader = FRAG_DECL + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <map_fragment>",
          `#include <map_fragment>\n${FRAG_INJECT}`
        );
      };

      mat.customProgramCacheKey = () => "santa-blush-v2";
      mesh.material = mat;
    });
    return c;
  }, [scene, blushUniforms]);

  return (
    <Center>
      <group scale={3}>
        <primitive object={head} />
        <SantaBrows  expression={expression} faceX={faceX} />
        <SantaMouth  expression={expression} faceX={faceX} />
        <SantaCheeks expression={expression} uniforms={blushUniforms} />
        <SantaEyes   expression={expression} faceX={faceX} />
      </group>
    </Center>
  );
}
