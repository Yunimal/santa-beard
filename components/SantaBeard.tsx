"use client";
import { useMemo } from "react";
import { useControls, folder } from "leva";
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
    sideStartY, sideEndY, sideWidth, sideOffsetX, sideEmbed,
    mustY, mustZ, mustSpreadX, mustThickness, mustCurlY,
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
    구레나룻: folder({
      sideStartY:  { value: 0.58,  min: 0.3,  max: 0.8,  step: 0.005, label: "시작 높이" },
      sideEndY:    { value: 0.17,  min: -0.1, max: 0.4,  step: 0.005, label: "끝 높이" },
      sideWidth:   { value: 0.040, min: 0.01, max: 0.1,  step: 0.005, label: "폭" },
      sideOffsetX: { value: 0.21,  min: 0.1,  max: 0.35, step: 0.005, label: "귀에서 떨어진 거리" },
      sideEmbed:   { value: 0.025, min: 0.0,  max: 0.06, step: 0.002, label: "파묻히는 깊이" },
    }, { collapsed: true }),
    콧수염: folder({
      mustY:         { value: 0.44,  min: 0.2,  max: 0.7,  step: 0.005, label: "Y 위치" },
      mustZ:         { value: 0.31,  min: 0.1,  max: 0.5,  step: 0.005, label: "Z 위치" },
      mustSpreadX:   { value: 0.085, min: 0.02, max: 0.2,  step: 0.005, label: "좌우 폭" },
      mustThickness: { value: 0.038, min: 0.01, max: 0.1,  step: 0.002, label: "두께" },
      mustCurlY:     { value: 0.025, min: 0.0,  max: 0.1,  step: 0.002, label: "끝 말림 정도" },
    }, { collapsed: true }),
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

  // ── 턱수염 ───────────────────────────────────────────────────────────────
  const beardSpheres = useMemo((): Sphere[] => {
    const result: Sphere[] = [];
    const rCount = Math.round(rowCount);
    for (let i = 0; i < rCount; i++) {
      const t = rCount > 1 ? i / (rCount - 1) : 0;
      const y = startY - i * rowSpacing;
      const rBase = sphereSizeTop + (sphereSizeBottom - sphereSizeTop) * t;
      const r = rBase * (1 + overlapFraction);
      const angleSpan = angleSpanTop + (angleSpanBottom - angleSpanTop) * t;
      const n = Math.max(1, Math.round(topRowSpheres * (angleSpan / angleSpanTop)));
      const embed = embedDepth * (1 - t);
      for (let j = 0; j < n; j++) {
        const theta = n > 1 ? -angleSpan + (j * 2 * angleSpan) / (n - 1) : 0;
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

  // ── 구레나룻 ─────────────────────────────────────────────────────────────
  // Z는 턱선 타원에서 sideOffsetX에 해당하는 각도의 Z를 그대로 사용
  const sideSpheres = useMemo((): Sphere[] => {
    const result: Sphere[] = [];
    const height = sideStartY - sideEndY;
    if (height <= 0) return result;
    // 얼굴 타원에서 sideOffsetX 위치의 Z 추정
    const ratio = Math.min(1, sideOffsetX / Math.max(jawRadiusX, 0.001));
    const sideZBase = frontZ - jawRadiusZ * (1 - Math.sqrt(1 - ratio * ratio));
    const numRows = Math.max(2, Math.round(height / (sideWidth * 1.3)));
    const r = sideWidth * 1.4;
    for (let i = 0; i < numRows; i++) {
      const t = numRows > 1 ? i / (numRows - 1) : 0;
      const y = sideStartY - t * height;
      // rowIndex=0(위)이 파묻힘, 아래로 내려갈수록 자연스럽게 나옴
      const z = sideZBase - sideEmbed * (1 - t);
      for (const side of [-1, 1] as const) {
        result.push({ x: faceX + side * sideOffsetX, y, z, r, rowIndex: i });
      }
    }
    return result;
  }, [faceX, sideStartY, sideEndY, sideOffsetX, sideWidth, sideEmbed, frontZ, jawRadiusX, jawRadiusZ]);

  // ── 콧수염 ───────────────────────────────────────────────────────────────
  const mustSpheres = useMemo((): Sphere[] => {
    const result: Sphere[] = [];
    const nPerSide = 5;
    const r = mustThickness * 1.4;
    for (const side of [-1, 1] as const) {
      for (let j = 0; j < nPerSide; j++) {
        const t = j / (nPerSide - 1); // 0=안쪽, 1=바깥쪽
        const x = faceX + side * t * mustSpreadX;
        // 바깥으로 갈수록 아래로 둥글게 말림
        const y = mustY - mustCurlY * t * t;
        result.push({ x, y, z: mustZ, r, rowIndex: j });
      }
    }
    return result;
  }, [faceX, mustY, mustZ, mustSpreadX, mustThickness, mustCurlY]);

  const rCount = Math.round(rowCount);
  const sideRowCount = Math.max(2, Math.round((sideStartY - sideEndY) / (sideWidth * 1.3)));
  const nMustPerSide = 5;

  return (
    <group>
      {/* 턱수염 — 아래줄부터 줄어듦 */}
      {beardSpheres.map((s, idx) => {
        const rowScale = Math.min(1, Math.max(0, beardAmount * rCount - s.rowIndex));
        if (rowScale <= 0) return null;
        return (
          <mesh key={`b${idx}`} position={[s.x, s.y, s.z]} material={mat}>
            <sphereGeometry args={[s.r * rowScale, 12, 12]} />
          </mesh>
        );
      })}

      {/* 구레나룻 — beardAmount 0.5 이하에서 아래줄부터 줄어듦 */}
      {sideSpheres.map((s, idx) => {
        const norm = Math.min(1, beardAmount / 0.5);
        const rowScale = Math.min(1, Math.max(0, norm * sideRowCount - s.rowIndex));
        if (rowScale <= 0) return null;
        return (
          <mesh key={`s${idx}`} position={[s.x, s.y, s.z]} material={mat}>
            <sphereGeometry args={[s.r * rowScale, 12, 12]} />
          </mesh>
        );
      })}

      {/* 콧수염 — beardAmount 0.2 이하에서 바깥구부터 줄어듦 */}
      {mustSpheres.map((s, idx) => {
        const norm = Math.min(1, beardAmount / 0.2);
        const sphereScale = Math.min(1, Math.max(0, norm * nMustPerSide - s.rowIndex));
        if (sphereScale <= 0) return null;
        return (
          <mesh key={`m${idx}`} position={[s.x, s.y, s.z]} material={mat}>
            <sphereGeometry args={[s.r * sphereScale, 12, 12]} />
          </mesh>
        );
      })}
    </group>
  );
}
