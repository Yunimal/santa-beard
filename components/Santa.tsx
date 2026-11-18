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
// 버텍스: position 애트리뷰트(모델 공간)를 varying으로 넘김
const VERT_DECL   = `varying vec3 vBlushPos;`;
const VERT_INJECT = `vBlushPos = position;`;

// 프래그먼트: map_fragment 직후 diffuseColor.rgb를 물들임 → 조명이 블러시 위에 적용됨
const FRAG_DECL = `
varying vec3 vBlushPos;
uniform vec3  uBlushL;
uniform vec3  uBlushR;
uniform float uBlushRadius;
uniform float uBlushOpacity;
uniform vec3  uBlushColor;
`;
const FRAG_INJECT = `
{
  float dL    = length(vBlushPos - uBlushL);
  float dR    = length(vBlushPos - uBlushR);
  float blush = max(1.0 - smoothstep(0.0, uBlushRadius, dL),
                    1.0 - smoothstep(0.0, uBlushRadius, dR)) * uBlushOpacity;
  diffuseColor.rgb = mix(diffuseColor.rgb, uBlushColor, blush);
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
    uBlushL:       { value: new THREE.Vector3(-0.14, 0.38, 0.30) },
    uBlushR:       { value: new THREE.Vector3( 0.14, 0.38, 0.30) },
    uBlushRadius:  { value: 0.12 },
    uBlushOpacity: { value: 0.3 },
    uBlushColor:   { value: new THREE.Color("#ff9999") },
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

        // varying 선언
        shader.vertexShader   = VERT_DECL + "\n" + shader.vertexShader;
        shader.fragmentShader = FRAG_DECL + shader.fragmentShader;

        // 버텍스: begin_vertex 직후에 모델 공간 위치 저장
        shader.vertexShader = shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>\n${VERT_INJECT}`
        );

        // 프래그먼트: map_fragment 직후 diffuseColor 물들이기
        shader.fragmentShader = shader.fragmentShader.replace(
          "#include <map_fragment>",
          `#include <map_fragment>\n${FRAG_INJECT}`
        );
      };

      // 이 머티리얼만의 셰이더 프로그램 캐시 키 (다른 MeshPhysical과 공유 방지)
      mat.customProgramCacheKey = () => "santa-blush-v1";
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
