export interface FloorStrandDatum {
  curl:      number;  // 0-1
  thickness: number;  // 0-1
  x:         number;  // world x
  z:         number;  // world z
  yOff:      number;  // height above FLOOR_WORLD_Y
  rotY:      number;  // strand direction (radians)
  tiltX:     number;  // small deviation from flat (radians)
  tiltZ:     number;  // small roll deviation (radians)
}

function gaussRand(sigma: number): number {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function generateFloorData(
  count = 2000,
  sigma = 0.9,
  peakHeight = 0.1,
  hillWidth = 0.72,
): FloorStrandDatum[] {
  const data: FloorStrandDatum[] = [];
  for (let i = 0; i < count; i++) {
    const x  = gaussRand(sigma);
    const z  = gaussRand(sigma);
    const r2 = x * x + z * z;
    const yOff = peakHeight * Math.exp(-r2 / hillWidth) + Math.random() * 0.02;
    data.push({
      curl:      Math.random(),
      thickness: Math.random(),
      x, z, yOff,
      rotY:  Math.random() * Math.PI * 2,
      tiltX: (Math.random() - 0.5) * 0.4,
      tiltZ: (Math.random() - 0.5) * 0.4,
    });
  }
  return data;
}
