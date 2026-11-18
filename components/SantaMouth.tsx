"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useControls } from "leva";
import * as THREE from "three";
import { type Expression, EXPR } from "./santaExpressions";

const MOUTH = {
  color:      "#c87c62",
  tubeRadius: 0.0147,
  segments:   20,
  arcWidth:   0.06,
  arcDepth:   0.03,
  y:          0.23,
  z:          0.3000,
};

function buildMouthGeom(width: number, cy1: number, cy2: number): THREE.TubeGeometry {
  const half = width / 2;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-width, 0,   0),
    new THREE.Vector3(-half,  cy1, 0),
    new THREE.Vector3( half,  cy2, 0),
    new THREE.Vector3( width, 0,   0),
  ]);
  return new THREE.TubeGeometry(curve, MOUTH.segments, MOUTH.tubeRadius, 8, false);
}

type Anim = { cy1: number; cy2: number; width: number; y: number };

export function SantaMouth({
  expression,
  faceX,
}: {
  expression: Expression;
  faceX: number;
}) {
  const { mouthY, mouthArcWidth, mouthArcDepth } = useControls("입", {
    mouthY:        { value: MOUTH.y,        min: 0.10, max: 0.50, step: 0.005 },
    mouthArcWidth: { value: MOUTH.arcWidth, min: 0.02, max: 0.15, step: 0.005 },
    mouthArcDepth: { value: MOUTH.arcDepth, min: 0.00, max: 0.08, step: 0.002 },
  });

  const anim = useRef<Anim>({
    cy1:   -MOUTH.arcDepth,
    cy2:   -MOUTH.arcDepth,
    width:  MOUTH.arcWidth,
    y:      MOUTH.y,
  });
  const prevGeom = useRef({
    width: MOUTH.arcWidth,
    cy1:  -MOUTH.arcDepth,
    cy2:  -MOUTH.arcDepth,
  });
  const meshRef = useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    const e = EXPR[expression];
    const targetCy1   = expression === "idle" ? -mouthArcDepth : e.mouthCy1;
    const targetCy2   = expression === "idle" ? -mouthArcDepth : e.mouthCy2;
    const targetWidth = expression === "idle" ? mouthArcWidth  : e.mouthWidth;
    const targetY     = expression === "idle" ? mouthY         : e.mouthY;

    const t = 1 - Math.exp(-15 * delta);
    const a = anim.current;
    a.cy1   += (targetCy1   - a.cy1)   * t;
    a.cy2   += (targetCy2   - a.cy2)   * t;
    a.width += (targetWidth - a.width) * t;
    a.y     += (targetY     - a.y)     * t;

    if (meshRef.current) {
      meshRef.current.position.x = faceX;
      meshRef.current.position.y = a.y;

      const p = prevGeom.current;
      if (
        Math.abs(a.width - p.width) > 5e-5 ||
        Math.abs(a.cy1   - p.cy1)   > 5e-5 ||
        Math.abs(a.cy2   - p.cy2)   > 5e-5
      ) {
        p.width = a.width;
        p.cy1   = a.cy1;
        p.cy2   = a.cy2;
        const old = meshRef.current.geometry;
        meshRef.current.geometry = buildMouthGeom(a.width, a.cy1, a.cy2);
        old.dispose();
      }
    }
  });

  const mat = useMemo(
    () => new THREE.MeshPhysicalMaterial({
      color: MOUTH.color, roughness: 0.4, metalness: 0,
      clearcoat: 0.4, clearcoatRoughness: 0.3,
    }),
    []
  );

  const initGeom = useMemo(
    () => buildMouthGeom(MOUTH.arcWidth, -MOUTH.arcDepth, -MOUTH.arcDepth),
    []
  );

  return (
    <mesh
      ref={meshRef}
      position={[faceX, MOUTH.y, MOUTH.z]}
      geometry={initGeom}
      material={mat}
    />
  );
}
