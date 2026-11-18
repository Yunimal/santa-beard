"use client";
import { useMemo } from "react";
import { useControls } from "leva";
import * as THREE from "three";

type Sphere = { x: number; y: number; z: number; r: number; rowIndex: number };

export function SantaBeard({ faceX }: { faceX: number }) {
  const {
    startY, frontZ, jawRadiusX, jawRadiusZ,
    rowCount, rowSpacing,
    topRowSpheres, sphereSizeTop, sphereSizeBottom,
    overlapFraction, embedDepth,
    angleSpanTop, angleSpanBottom,
    beardColor, beardAmount,
  } = useControls("수염", {
    startY:           { value: 0.14,  min: -0.1, max: 0.4,  step: 0.005, label: "시작 높이 (Y)" },
    frontZ:           { value: 0.27,  min: 0.1,  max: 0.5,  step: 0.005, label: "앞 Z 위치" },
    jawRadiusX:       { value: 0.22,  min: 0.1,  max: 0.4,  step: 0.005, label: "턱선 가로 반경" },
    jawRadiusZ:       { value: 0.14,  min: 0.05, max: 0.3,  step: 0.005, label: "턱선 앞뒤 반경" },
    rowCount:         { value: 4,     min: 2,    max: 6,    step: 1,     label: "줄 수" },
    rowSpacing:       { value: 0.065, min: 0.02, max: 0.15, step: 0.005, label: "줄 간격" },
    topRowSpheres:    { value: 11,    min: 3,    max: 20,   step: 1,     label: "위줄 구 개수" },
    sphereSizeTop:    { value: 0.055, min: 0.01, max: 0.15, step: 0.005, label: "구 크기 (위줄)" },
    sphereSizeBottom: { value: 0.080, min: 0.01, max: 0.20, step: 0.005, label: "구 크기 (아래줄)" },
    overlapFraction:  { value: 0.40,  min: 0.0,  max: 0.8,  step: 0.05,  label: "겹침 비율" },
    embedDepth:       { value: 0.015, min: 0.0,  max: 0.06, step: 0.002, label: "얼굴 파묻힘 깊이" },
    angleSpanTop:     { value: 1.45,  min: 0.3,  max: 2.0,  step: 0.05,  label: "각도 범위 (위줄, rad)" },
    angleSpanBottom:  { value: 0.55,  min: 0.1,  max: 1.5,  step: 0.05,  label: "각도 범위 (아래줄, rad)" },
    beardColor:       { value: "#f4efe6",                                 label: "색" },
    beardAmount:      { value: 1.0,   min: 0.0,  max: 1.0,  step: 0.01,  label: "수염량 (0~1)" },
  });

  const mat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color:              beardColor,
        roughness:          0.4,
        metalness:          0,
        clearcoat:          0.4,
        clearcoatRoughness: 0.3,
      }),
    [beardColor],
  );

  const spheres = useMemo((): Sphere[] => {
    const result: Sphere[] = [];
    const rCount = Math.round(rowCount);

    for (let i = 0; i < rCount; i++) {
      // t=0 → 위줄(top), t=1 → 아래줄(bottom)
      const t = rCount > 1 ? i / (rCount - 1) : 0;
      const y = startY - i * rowSpacing;

      // 구 반지름: 베이스 크기 × (1 + 겹침 비율) → 겹침 조절
      const rBase = sphereSizeTop + (sphereSizeBottom - sphereSizeTop) * t;
      const r = rBase * (1 + overlapFraction);

      // 각도 범위: 위줄은 넓게, 아래줄은 좁게
      const angleSpan = angleSpanTop + (angleSpanBottom - angleSpanTop) * t;

      // 구 개수: 위줄 개수 × (각도 비율)
      const n = Math.max(1, Math.round(topRowSpheres * (angleSpan / angleSpanTop)));

      // 위줄일수록 얼굴 안쪽으로 더 파묻음 (틈 방지)
      const embed = embedDepth * (1 - t);

      for (let j = 0; j < n; j++) {
        const theta = n > 1 ? -angleSpan + (j * 2 * angleSpan) / (n - 1) : 0;
        // 턱선 타원: 정면(θ=0)이 frontZ, 옆으로 갈수록 뒤로 휘어 들어감
        const x = faceX + jawRadiusX * Math.sin(theta);
        const z = frontZ - jawRadiusZ * (1 - Math.cos(theta)) - embed;
        result.push({ x, y, z, r, rowIndex: i });
      }
    }

    return result;
  }, [
    rowCount, startY, rowSpacing,
    sphereSizeTop, sphereSizeBottom, overlapFraction,
    jawRadiusX, jawRadiusZ, frontZ,
    angleSpanTop, angleSpanBottom,
    topRowSpheres, embedDepth, faceX,
  ]);

  const rCount = Math.round(rowCount);

  return (
    <group>
      {spheres.map((s, idx) => {
        // 아래줄(rowIndex 큰 쪽)부터 먼저 작아지며 사라짐
        // rowIndex=0(위줄): beardAmount가 0에 가까울 때까지 버팀
        // rowIndex=rCount-1(아래줄): beardAmount가 1에서 내려가자마자 사라지기 시작
        const rowScale = Math.min(1, Math.max(0, beardAmount * rCount - s.rowIndex));
        if (rowScale <= 0) return null;
        return (
          <mesh key={idx} position={[s.x, s.y, s.z]} material={mat}>
            <sphereGeometry args={[s.r * rowScale, 12, 12]} />
          </mesh>
        );
      })}
    </group>
  );
}
