"use client";
import { useMemo } from "react";
import { useGLTF, Center } from "@react-three/drei";
import * as THREE from "three";

useGLTF.preload("/models/santa-head.glb");

export type Expression = "idle" | "frown" | "pain" | "happy";

export function Santa({ expression = "idle" }: { expression?: Expression }) {
  const { scene } = useGLTF("/models/santa-head.glb");

  const head = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        const old = mesh.material as THREE.MeshStandardMaterial;
        console.log("텍스처 있음?", !!old.map);
        // 원래 색칠(텍스처)은 그대로 두고, 질감만 매끈한 비닐 느낌으로
        mesh.material = new THREE.MeshPhysicalMaterial({
          map: old.map,
          normalMap: old.normalMap,
          color: old.color,
          roughness: 0.4,
          clearcoat: 0.4,
          clearcoatRoughness: 0.3,
        });
      }
    });
    return c;
  }, [scene]);

  return (
    <Center>
      <primitive object={head} scale={3} />
    </Center>
  );
}