import * as THREE from "three";

export function extractFaces(
  geo: THREE.BufferGeometry,
  faceIndices: Set<number>,
): THREE.BufferGeometry {
  const posAttr   = geo.getAttribute("position") as THREE.BufferAttribute;
  const indexAttr = geo.getIndex();
  const positions: number[] = [];
  for (const fi of faceIndices) {
    let ia: number, ib: number, ic: number;
    if (indexAttr) {
      ia = indexAttr.getX(fi * 3);
      ib = indexAttr.getX(fi * 3 + 1);
      ic = indexAttr.getX(fi * 3 + 2);
    } else { ia = fi * 3; ib = ia + 1; ic = ia + 2; }
    for (const vi of [ia, ib, ic])
      positions.push(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  result.computeVertexNormals();
  return result;
}

export function buildStrandGeo(
  rootR: number, tipR: number,
  segments: number, radial: number, curve: number,
): THREE.BufferGeometry {
  const pts = Array.from({ length: segments + 1 }, (_, i) => {
    const t = i / segments;
    return new THREE.Vector3(0, t, curve * t * t);
  });
  const spline = new THREE.CatmullRomCurve3(pts);
  const frames  = spline.computeFrenetFrames(segments, false);
  const sPts    = spline.getSpacedPoints(segments);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const r = rootR + (tipR - rootR) * t;
    const p = sPts[i], N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      pos.push(
        p.x + r * (Math.cos(a) * N.x + Math.sin(a) * B.x),
        p.y + r * (Math.cos(a) * N.y + Math.sin(a) * B.y),
        p.z + r * (Math.cos(a) * N.z + Math.sin(a) * B.z),
      );
    }
  }
  for (let i = 0; i < segments; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const tc = pos.length / 3, tp = sPts[segments];
  pos.push(tp.x, tp.y, tp.z);
  const tr = segments * (radial + 1);
  for (let j = 0; j < radial; j++) idx.push(tr + j, tc, tr + j + 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildFallingStrandGeo(thickness: number, curl: number, lenMul = 1, thickMul = 1): THREE.BufferGeometry {
  const radius  = (0.012 + thickness * 0.025) * thickMul;
  const length  = (0.15  + thickness * 0.08)  * lenMul;
  const turns   = curl * 3;                   // 0 = 직선, 3 = 나선형
  const helixR  = curl * 0.025;
  const segments = 24;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = t * Math.PI * 2 * turns;
    pts.push(new THREE.Vector3(helixR * Math.cos(a), t * length, helixR * Math.sin(a)));
  }
  return buildTaperedTube(new THREE.CatmullRomCurve3(pts), segments, 6, radius * 0.4, radius);
}

export function buildTaperedTube(
  curve: THREE.CatmullRomCurve3,
  segments: number, radial: number,
  endR: number, midR: number,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(segments, false);
  const sPts   = curve.getSpacedPoints(segments);
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const r = endR + (midR - endR) * Math.sin(t * Math.PI);
    const p = sPts[i], N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      pos.push(
        p.x + r * (Math.cos(a) * N.x + Math.sin(a) * B.x),
        p.y + r * (Math.cos(a) * N.y + Math.sin(a) * B.y),
        p.z + r * (Math.cos(a) * N.z + Math.sin(a) * B.z),
      );
      uvs.push(j / radial, t); // U = circumference, V = length
    }
  }
  for (let i = 0; i < segments; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv",       new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
