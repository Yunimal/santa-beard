"use client";
import { useRef, useState, useEffect, useMemo, useCallback } from "react";
import { useGLTF, Html } from "@react-three/drei";
import { useControls, button } from "leva";
import * as THREE from "three";
import { ThreeEvent } from "@react-three/fiber";

export type RegionData = { jaw: number[]; sideburn: number[] };

function buildOverlayGeo(
  geo: THREE.BufferGeometry,
  paintedFaces: Map<number, "jaw" | "sideburn">,
): THREE.BufferGeometry {
  const posAttr = geo.getAttribute("position") as THREE.BufferAttribute;
  const indexAttr = geo.getIndex();
  const positions: number[] = [];
  const colors: number[] = [];
  const jawColor  = new THREE.Color("#3366ff");
  const sideColor = new THREE.Color("#22cc55");

  for (const [faceIdx, zone] of paintedFaces) {
    let ia: number, ib: number, ic: number;
    if (indexAttr) {
      ia = indexAttr.getX(faceIdx * 3);
      ib = indexAttr.getX(faceIdx * 3 + 1);
      ic = indexAttr.getX(faceIdx * 3 + 2);
    } else {
      ia = faceIdx * 3; ib = ia + 1; ic = ia + 2;
    }
    const c = zone === "jaw" ? jawColor : sideColor;
    for (const vi of [ia, ib, ic]) {
      positions.push(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
      colors.push(c.r, c.g, c.b);
    }
  }

  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  result.setAttribute("color",    new THREE.Float32BufferAttribute(colors, 3));
  return result;
}

export function BeardPainter({
  onPaintModeChange,
}: {
  onPaintModeChange?: (v: boolean) => void;
}) {
  const { scene } = useGLTF("/models/santa-head.glb");

  const [paintedFaces, setPaintedFaces] = useState<Map<number, "jaw" | "sideburn">>(new Map());
  const [savedJson, setSavedJson] = useState<string | null>(null);
  const paintedFacesRef = useRef(paintedFaces);
  useEffect(() => { paintedFacesRef.current = paintedFaces; }, [paintedFaces]);

  const isPointerDown = useRef(false);
  const hitMeshRef    = useRef<THREE.Mesh>(null);

  // find head mesh (largest vertex count)
  const headMesh = useMemo<THREE.Mesh | null>(() => {
    let best: THREE.Mesh | null = null;
    let maxV = 0;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const c = m.geometry?.attributes?.position?.count ?? 0;
      if (c > maxV) { maxV = c; best = m; }
    });
    return best;
  }, [scene]);

  // precompute face centers in mesh local space
  const faceCenters = useMemo<THREE.Vector3[]>(() => {
    if (!headMesh) return [];
    const geo       = headMesh.geometry;
    const posAttr   = geo.getAttribute("position") as THREE.BufferAttribute;
    const indexAttr = geo.getIndex();
    const count     = indexAttr ? indexAttr.count / 3 : posAttr.count / 3;
    const out: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      let ia: number, ib: number, ic: number;
      if (indexAttr) {
        ia = indexAttr.getX(i * 3);
        ib = indexAttr.getX(i * 3 + 1);
        ic = indexAttr.getX(i * 3 + 2);
      } else { ia = i * 3; ib = ia + 1; ic = ia + 2; }
      out.push(new THREE.Vector3(
        (posAttr.getX(ia) + posAttr.getX(ib) + posAttr.getX(ic)) / 3,
        (posAttr.getY(ia) + posAttr.getY(ib) + posAttr.getY(ic)) / 3,
        (posAttr.getZ(ia) + posAttr.getZ(ib) + posAttr.getZ(ic)) / 3,
      ));
    }
    return out;
  }, [headMesh]);

  // load existing beard-region.json
  useEffect(() => {
    fetch("/beard-region.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: RegionData | null) => {
        if (!data) return;
        const map = new Map<number, "jaw" | "sideburn">();
        data.jaw?.forEach((i) => map.set(i, "jaw"));
        data.sideburn?.forEach((i) => map.set(i, "sideburn"));
        if (map.size > 0) setPaintedFaces(map);
      })
      .catch(() => {});
  }, []);

  // hit mesh matrix (aligns with actual head mesh)
  const meshMatrix = useMemo(() => {
    if (!headMesh) return new THREE.Matrix4();
    scene.updateMatrixWorld(true);
    return headMesh.matrixWorld.clone();
  }, [headMesh, scene]);

  const { paintMode, paintType, brushSize } = useControls("수염 영역 칠하기", {
    paintMode: { value: false, label: "칠하기 모드" },
    paintType: {
      value: "jaw",
      options: { "턱수염 (파란색)": "jaw", "구레나룻 (초록색)": "sideburn", "지우개": "erase" },
      label: "칠하기 종류",
    },
    brushSize: { value: 0.025, min: 0.003, max: 0.12, step: 0.002, label: "붓 크기" },
    "영역 저장": button(() => {
      const faces = paintedFacesRef.current;
      const jaw: number[] = [], sideburn: number[] = [];
      faces.forEach((zone, fi) => {
        if (zone === "jaw") jaw.push(fi); else sideburn.push(fi);
      });
      const json = JSON.stringify({ jaw, sideburn }, null, 2);
      navigator.clipboard.writeText(json).catch(() => {});
      setSavedJson(json);
    }),
  });

  useEffect(() => { onPaintModeChange?.(paintMode); }, [paintMode, onPaintModeChange]);

  const doPaint = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (!paintMode || !headMesh) return;
      const faceIdx = e.faceIndex;
      if (faceIdx == null || faceIdx < 0) return;

      const localHit = hitMeshRef.current
        ? hitMeshRef.current.worldToLocal(e.point.clone())
        : e.point.clone();

      const toPaint: number[] = [faceIdx];
      for (let i = 0; i < faceCenters.length; i++) {
        if (i !== faceIdx && faceCenters[i].distanceTo(localHit) < brushSize) {
          toPaint.push(i);
        }
      }

      setPaintedFaces((prev) => {
        const next = new Map(prev);
        for (const fi of toPaint) {
          if (paintType === "erase") next.delete(fi);
          else next.set(fi, paintType as "jaw" | "sideburn");
        }
        return next;
      });
    },
    [paintMode, headMesh, faceCenters, brushSize, paintType],
  );

  const overlayGeo = useMemo(() => {
    if (!headMesh || paintedFaces.size === 0) return null;
    return buildOverlayGeo(headMesh.geometry, paintedFaces);
  }, [headMesh, paintedFaces]);

  if (!paintMode || !headMesh) return null;

  return (
    <group>
      {/* invisible hit surface */}
      <mesh
        ref={hitMeshRef}
        geometry={headMesh.geometry}
        matrix={meshMatrix}
        matrixAutoUpdate={false}
        onPointerDown={(e) => {
          e.stopPropagation();
          isPointerDown.current = true;
          doPaint(e);
        }}
        onPointerMove={(e) => {
          if (!isPointerDown.current) return;
          e.stopPropagation();
          doPaint(e);
        }}
        onPointerUp={() => { isPointerDown.current = false; }}
        onPointerLeave={() => { isPointerDown.current = false; }}
      >
        <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.FrontSide} />
      </mesh>

      {/* painted overlay */}
      {overlayGeo && (
        <mesh geometry={overlayGeo} matrix={meshMatrix} matrixAutoUpdate={false} renderOrder={1}>
          <meshBasicMaterial
            vertexColors
            transparent
            opacity={0.55}
            side={THREE.DoubleSide}
            depthTest={false}
          />
        </mesh>
      )}

      {/* JSON output panel */}
      {savedJson && (
        <Html fullscreen zIndexRange={[200, 0]}>
          <div
            style={{
              position: "fixed",
              top: 12,
              right: 12,
              width: 340,
              maxHeight: "55vh",
              overflow: "auto",
              background: "rgba(0,0,0,0.88)",
              color: "#e8e8e8",
              padding: "12px 14px",
              borderRadius: 8,
              fontFamily: "monospace",
              fontSize: 11,
              zIndex: 200,
              boxSizing: "border-box",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, alignItems: "center" }}>
              <span style={{ color: "#66ff88", fontWeight: "bold" }}>클립보드에 복사됨 ✓</span>
              <button
                onClick={() => setSavedJson(null)}
                style={{ background: "none", border: "none", color: "#aaa", cursor: "pointer", fontSize: 16, lineHeight: 1 }}
              >
                ✕
              </button>
            </div>
            <pre style={{ margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>{savedJson}</pre>
          </div>
        </Html>
      )}
    </group>
  );
}
