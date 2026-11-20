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

export function generateFloorData(count = 2000): FloorStrandDatum[] {
  const data: FloorStrandDatum[] = [];
  const sigma = 0.9;
  for (let i = 0; i < count; i++) {
    const x  = gaussRand(sigma);
    const z  = gaussRand(sigma);
    const r2 = x * x + z * z;
    // 가운데 볼록 언덕: Gaussian 높이 프로파일
    const yOff = 0.1 * Math.exp(-r2 / 0.72) + Math.random() * 0.02;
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

// 나중에 서버 데이터로 교체할 때 이 export를 바꾸면 됨
export const FLOOR_DATA = generateFloorData(2000);
