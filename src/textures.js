import * as THREE from 'three';
import { hash2 } from './noise.js';

// Procedural surface maps: noise colour, a matching normal map and a roughness map, all generated at start-up.
// Nothing is downloaded, so the install size is not affected.

// Smooth tileable value noise on a size x size grid with `cells` cells per side.
function tileableNoise(size, cells, seed) {
  const grid = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) grid[j * cells + i] = hash2(i, j, seed);
  const out = new Float32Array(size * size);
  const s = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, fy = (y / size) * cells;
      const i0 = Math.floor(fx) % cells, j0 = Math.floor(fy) % cells;
      const i1 = (i0 + 1) % cells, j1 = (j0 + 1) % cells;
      const u = s(fx - Math.floor(fx)), v = s(fy - Math.floor(fy));
      const a = grid[j0 * cells + i0], b = grid[j0 * cells + i1];
      const c = grid[j1 * cells + i0], d = grid[j1 * cells + i1];
      out[y * size + x] = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    }
  }
  return out;
}

// Fractal noise: several octaves, tileable.
function fractalNoise(size, baseCells, octaves, seed) {
  const out = new Float32Array(size * size);
  let amp = 1, norm = 0, cells = baseCells;
  for (let o = 0; o < octaves; o++) {
    const n = tileableNoise(size, cells, seed + o * 31);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    norm += amp;
    amp *= 0.5;
    cells *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= norm;
  return out;
}

// Build a texture from a float height field: colour = tint * height, normal from the height gradient, roughness from a second field.
function packMaps(size, height, rough, tint, normalStrength) {
  const col = document.createElement('canvas');
  const nrm = document.createElement('canvas');
  const rgh = document.createElement('canvas');
  for (const c of [col, nrm, rgh]) { c.width = c.height = size; }
  const cc = col.getContext('2d'), nc = nrm.getContext('2d'), rc = rgh.getContext('2d');
  const ci = cc.createImageData(size, size), ni = nc.createImageData(size, size), ri = rc.createImageData(size, size);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = height[y * size + x];
      const o = (y * size + x) * 4;
      const k = 0.7 + 0.5 * h;
      ci.data[o] = Math.min(255, tint[0] * 255 * k);
      ci.data[o + 1] = Math.min(255, tint[1] * 255 * k);
      ci.data[o + 2] = Math.min(255, tint[2] * 255 * k);
      ci.data[o + 3] = 255;
      const dx = (at(x + 1, y) - at(x - 1, y)) * normalStrength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * normalStrength;
      const L = Math.hypot(dx, dy, 1);
      ni.data[o] = (-dx / L * 0.5 + 0.5) * 255;
      ni.data[o + 1] = (-dy / L * 0.5 + 0.5) * 255;
      ni.data[o + 2] = (1 / L * 0.5 + 0.5) * 255;
      ni.data[o + 3] = 255;
      const r = Math.min(255, (rough[y * size + x] * 0.6 + 0.25) * 255);
      ri.data[o] = r; ri.data[o + 1] = r; ri.data[o + 2] = r; ri.data[o + 3] = 255;
    }
  }
  cc.putImageData(ci, 0, 0);
  nc.putImageData(ni, 0, 0);
  rc.putImageData(ri, 0, 0);
  const mk = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { map: mk(col, true), normalMap: mk(nrm, false), roughnessMap: mk(rgh, false) };
}

// Ground: grass-soil with fine detail (the procedural noise and normal map requested for terrain).
export function groundMaps(size = 256) {
  const h = fractalNoise(size, 8, 4, 101);
  const r = fractalNoise(size, 6, 3, 207);
  return packMaps(size, h, r, [0.36, 0.5, 0.22], 3.0);
}

// Rock: grey stone with strong bumps.
export function rockMaps(size = 256) {
  const h = fractalNoise(size, 6, 5, 311);
  const r = fractalNoise(size, 10, 2, 409);
  return packMaps(size, h, r, [0.5, 0.48, 0.44], 5.0);
}

// Concrete and facade stone for buildings and paths.
export function concreteMaps(size = 256) {
  const h = fractalNoise(size, 12, 3, 503);
  const r = fractalNoise(size, 8, 2, 601);
  return packMaps(size, h, r, [0.6, 0.6, 0.58], 2.0);
}
