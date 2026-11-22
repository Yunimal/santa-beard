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

export type StrandCategory = 'normal' | 'dim' | 'red' | 'green';

export interface FloorStrand extends FloorStrandDatum {
  id:       number;           // positive = real, negative = decorative
  category: StrandCategory;
}

// ID에서 결정론적 위치 생성 (같은 ID → 항상 같은 위치)
export function seededFloat(seed: number, slot: number): number {
  const x = Math.sin(seed * 9301 + slot * 49297 + 233) * 93847;
  return x - Math.floor(x);
}

export function seededStrandPos(
  id: number,
  sigma: number,
  peakHeight: number,
  hillWidth: number,
): Omit<FloorStrandDatum, 'curl' | 'thickness'> {
  const u1 = seededFloat(id, 0);
  const u2 = seededFloat(id, 1);
  const r   = sigma * Math.sqrt(-2 * Math.log(Math.max(u1, 1e-10)));
  const x   = r * Math.cos(2 * Math.PI * u2);
  const z   = r * Math.sin(2 * Math.PI * u2);
  const r2v = x * x + z * z;
  return {
    x, z,
    yOff:  peakHeight * Math.exp(-r2v / hillWidth) + seededFloat(id, 2) * 0.02,
    rotY:  seededFloat(id, 3) * Math.PI * 2,
    tiltX: (seededFloat(id, 4) - 0.5) * 0.4,
    tiltZ: (seededFloat(id, 5) - 0.5) * 0.4,
  };
}

export function gaussRand(sigma: number): number {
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
