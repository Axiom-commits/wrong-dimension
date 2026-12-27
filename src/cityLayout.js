// City layout shared by terrain, vegetation, collectibles and the city builder.
// No three.js import here, so every module can use it without cycles.
export const CITY = { cx: -215, cz: 120, hw: 80, hd: 80, ground: 4, roadW: 10, blend: 30 };
export const ROADS_X = [-52, -18, 18, 52]; // vertical road centres, offsets from cx
export const ROADS_Z = [-52, -18, 18, 52]; // horizontal road centres, offsets from cz
export const HALF_ROAD = CITY.roadW / 2;   // 5
export const EDGE = HALF_ROAD + 3;         // 8: building blocks start this far from a road centre

export function inCity(x, z, margin = 0) {
  return Math.abs(x - CITY.cx) < CITY.hw + margin && Math.abs(z - CITY.cz) < CITY.hd + margin;
}

// 0 inside the city, rising smoothly to 1 at `blend` metres outside it.
export function cityBlend(x, z) {
  const dx = Math.max(0, Math.abs(x - CITY.cx) - CITY.hw);
  const dz = Math.max(0, Math.abs(z - CITY.cz) - CITY.hd);
  const t = Math.min(1, Math.hypot(dx, dz) / CITY.blend);
  return t * t * (3 - 2 * t);
}

// Intervals between road edges along one axis, in absolute coordinates.
// `edge` is how far from each road centre the interval starts (use HALF_ROAD for sidewalks, EDGE for building blocks).
export function blockIntervals(centre, roads, half, edge) {
  const out = [];
  for (let i = 0; i <= roads.length; i++) {
    const a = i === 0 ? -half : roads[i - 1] + edge;
    const b = i === roads.length ? half : roads[i] - edge;
    if (b > a) out.push([centre + a, centre + b]);
  }
  return out;
}
