"use client";
import { useMemo, useState, useEffect, useRef } from "react";
import { useGLTF, Center } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { overlayStore } from "@/stores/overlayStore";
import { type Expression } from "./santaExpressions";
import { SantaBrows } from "./SantaBrows";
import { SantaMouth } from "./SantaMouth";
import { SantaCheeks, type BlushUniforms } from "./SantaCheeks";
import { SantaEyes } from "./SantaEyes";
import { SantaBeard } from "./SantaBeard";
import { BeardPainter, type RegionData } from "./BeardPainter";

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
  santaY = 0,
}: {
  expression?: Expression;
  onPaintModeChange?: (v: boolean) => void;
  santaY?: number;
}) {
  const [paintMode, setPaintMode] = useState(false);
  const [regionData, setRegionData] = useState<RegionData | null>(null);

  useEffect(() => { onPaintModeChange?.(paintMode); }, [paintMode, onPaintModeChange]);

  useEffect(() => {
    fetch("/beard-region.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: RegionData | null) => { if (data) setRegionData(data); })
      .catch(() => {});
  }, []);

  const { faceX } = useControls("얼굴 조정", {
    faceX: { value: FACE.x, min: -0.3, max: 0.3, step: 0.005 },
  });

  const { headPullAmount, headTiltMax } = useControls("산타 반응", {
    headPullAmount: { value: 0.15, min: 0, max: 0.5, step: 0.01, label: "끌려오는 정도" },
    headTiltMax:    { value: 5,    min: 0, max: 15,  step: 0.5,  label: "기울기 최대 (도)" },
  });
  const headPullAmountRef = useRef(headPullAmount);
  const headTiltMaxRef    = useRef(headTiltMax);
  useEffect(() => { headPullAmountRef.current = headPullAmount; }, [headPullAmount]);
  useEffect(() => { headTiltMaxRef.current    = headTiltMax;    }, [headTiltMax]);

  const innerGroupRef = useRef<THREE.Group>(null);
  // px/py/pz: 위치 스프링,  rx/rz: 회전 스프링 (라디안)
  const springRef = useRef({ px:0,py:0,pz:0, vx:0,vy:0,vz:0, rx:0,rz:0, rvx:0,rvz:0 });

  useFrame((_, dt) => {
    const { pullState, pullTension, pullFingerPos, pullGrabStartLocal } = overlayStore.get();

    let tpx=0, tpy=0, tpz=0, trx=0, trz=0;

    if (pullState === "grabbing" && pullTension > 0) {
      // drag 벡터: GLB 로컬 공간. 계층에 회전 없고 균일 스케일만 있으므로
      // 정규화 방향은 innerGroup(세계) 공간과 동일
      const dx = pullFingerPos[0] - pullGrabStartLocal[0];
      const dy = pullFingerPos[1] - pullGrabStartLocal[1];
      const dz = pullFingerPos[2] - pullGrabStartLocal[2];
      const len = Math.sqrt(dx*dx + dy*dy + dz*dz);
      if (len > 0.001) {
        const nx = dx/len, ny = dy/len, nz = dz/len;
        const amt = headPullAmountRef.current * pullTension;
        tpx = nx * amt;
        tpy = ny * amt;
        tpz = nz * amt;
        // 기울기: 당기는 방향으로 고개가 살짝 기움
        const maxRad = headTiltMaxRef.current * (Math.PI / 180);
        trx = -ny * maxRad * pullTension;  // 위아래 → X축 회전
        trz = -nx * maxRad * pullTension;  // 좌우   → Z축 회전
      }
    }

    const sp = springRef.current;
    const K = 250, D = 18;
    sp.vx  += ((tpx - sp.px) * K - sp.vx  * D) * dt;  sp.px  += sp.vx  * dt;
    sp.vy  += ((tpy - sp.py) * K - sp.vy  * D) * dt;  sp.py  += sp.vy  * dt;
    sp.vz  += ((tpz - sp.pz) * K - sp.vz  * D) * dt;  sp.pz  += sp.vz  * dt;
    sp.rvx += ((trx - sp.rx) * K - sp.rvx * D) * dt;  sp.rx  += sp.rvx * dt;
    sp.rvz += ((trz - sp.rz) * K - sp.rvz * D) * dt;  sp.rz  += sp.rvz * dt;

    if (innerGroupRef.current) {
      innerGroupRef.current.position.set(sp.px, sp.py, sp.pz);
      innerGroupRef.current.rotation.x = sp.rx;
      innerGroupRef.current.rotation.z = sp.rz;
    }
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

  return (
    <group position-y={santaY}>
    <group ref={innerGroupRef}>
    <Center>
      <group scale={3}>
        <primitive object={head} />
        <SantaBrows  expression={expression} faceX={faceX} />
        <SantaMouth  expression={expression} faceX={faceX} />
        <SantaCheeks expression={expression} uniforms={blushUniforms} faceX={faceX} />
        <SantaEyes   expression={expression} faceX={faceX} />
        <SantaBeard  faceX={faceX} paintMode={paintMode} regionData={regionData} />
        <BeardPainter onPaintModeChange={setPaintMode} regionData={regionData} />
      </group>
    </Center>
    </group>
    </group>
  );
}
