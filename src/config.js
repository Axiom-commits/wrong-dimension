// Shared tuning. Quality presets control the cost of the scene on each device.
export const WORLD_SEED = 20261227;
export const DAY_SECONDS = 1440; // one full in-game day takes 24 real minutes

// Every visual feature is a preset value, so Low can drop the expensive ones.
//   ao: ambient occlusion (GTAO) settings, or null
//   volFog: volumetric fog density, or null
//   motionBlur: strength multiplier, or 0
//   bloom: emissive glow; threshold is the brightness that starts to glow
//   reflect: planar reflection texture size on the plaza, or 0 for none
//   clearCoat: clear-coat strength on car paint (0..1)
//   detailScale: multiplies terrain and vegetation polygon counts (High polymesh)
//   exposure: ACES tone mapping exposure
export const QUALITY = {
  low: {
    maxPixelRatio: 1, antialias: false, shadows: false, mapSize: 512, shadowDist: 40, shadowSoft: null,
    segments: 150, trees: 260, rocks: 140, grass: 6000, fogDensity: 0.0042, cars: 8, peds: 6,
    ao: null, volFog: null, motionBlur: 0, bloom: { strength: 0.25, radius: 0.4, threshold: 0.9 },
    reflect: 0, clearCoat: 0, detailScale: 1, exposure: 1.0, textures: false,
  },
  medium: {
    maxPixelRatio: 1.5, antialias: false, shadows: true, mapSize: 1024, shadowDist: 55, shadowSoft: { radius: 4, blur: 6 },
    segments: 200, trees: 520, rocks: 260, grass: 14000, fogDensity: 0.003, cars: 14, peds: 12,
    ao: null, volFog: null, motionBlur: 0, bloom: { strength: 0.45, radius: 0.5, threshold: 0.82 },
    reflect: 256, clearCoat: 0.6, detailScale: 1, exposure: 1.0, textures: true,
  },
  high: {
    maxPixelRatio: 2, antialias: true, shadows: true, mapSize: 2048, shadowDist: 75, shadowSoft: { radius: 6, blur: 10 },
    segments: 300, trees: 900, rocks: 420, grass: 26000, fogDensity: 0.0022, cars: 22, peds: 20,
    ao: { intensity: 0.9, samples: 16 }, volFog: { density: 0.012 }, motionBlur: 0.8,
    bloom: { strength: 0.6, radius: 0.6, threshold: 0.78 },
    reflect: 512, clearCoat: 1.0, detailScale: 1.8, exposure: 1.05, textures: true,
  },
};
