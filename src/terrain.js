import * as THREE from 'three';
import { fbm, hash2, smoothstep, clamp } from './noise.js';
import { CITY, cityBlend } from './cityLayout.js';

export const WORLD_SIZE = 600; // metres, square

// Height of the ground at any world position. Used for the mesh AND for player ground snapping,
// so the character always stands exactly on what is drawn.
export function heightAt(x, z) {
  const d = Math.hypot(x, z);
  const base = fbm(x * 0.0035, z * 0.0035, 7, 5);
  let h = (base - 0.42) * 64;
  const ridgeN = fbm(x * 0.0042 + 91.3, z * 0.0042 - 17.1, 3, 4);
  const ridge = 1 - Math.abs(ridgeN * 2 - 1);
  h += Math.pow(ridge, 3.5) * 48 * smoothstep(0.5, 0.75, base);
  h += (fbm(x * 0.05, z * 0.05, 11, 3) - 0.5) * 1.6;
  // Flat meadow around the spawn point so the player starts on open ground.
  const k = smoothstep(14, 48, d);
  const hh = 3 + (h - 3) * k;
  // Flat ground under the city, blending back into the hills.
  return CITY.ground + (hh - CITY.ground) * cityBlend(x, z);
}

// Seamless 256px grass/soil detail texture (wraps cleanly when tiled).
export function makeDetailTexture() {
  const size = 256, cells = 16;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const grid = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) grid[j * cells + i] = hash2(i, j, 77);
  const s = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, fy = (y / size) * cells;
      const i0 = Math.floor(fx) % cells, j0 = Math.floor(fy) % cells;
      const i1 = (i0 + 1) % cells, j1 = (j0 + 1) % cells;
      const u = s(fx - Math.floor(fx)), v = s(fy - Math.floor(fy));
      const a = grid[j0 * cells + i0], b = grid[j0 * cells + i1];
      const c = grid[j1 * cells + i0], d = grid[j1 * cells + i1];
      const n = a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
      const val = 185 + n * 70;
      const o = (y * size + x) * 4;
      img.data[o] = val; img.data[o + 1] = val; img.data[o + 2] = val * 0.96; img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(WORLD_SIZE / 10, WORLD_SIZE / 10);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const mix = (a, b, t) => a + (b - a) * t;

export function createTerrain(segments, detailTex = null, surf = null) {
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;

  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = pos.getY(i), ny = nrm.getY(i);
    const n = fbm(x * 0.02, z * 0.02, 21, 3);
    // Grass: dark to bright green, varied by low-frequency noise.
    let r = mix(0.17, 0.36, n), g = mix(0.30, 0.50, n), b = mix(0.10, 0.18, n);
    // Dry meadow patches.
    const dry = smoothstep(0.58, 0.7, fbm(x * 0.011 + 5, z * 0.011, 31, 2)) * 0.7;
    r = mix(r, 0.5, dry); g = mix(g, 0.44, dry); b = mix(b, 0.24, dry);
    // Exposed rock on steep slopes and high ground.
    const rn = 0.8 + 0.4 * fbm(x * 0.08, z * 0.08, 41, 2);
    const rock = Math.max(smoothstep(0.8, 0.55, ny), smoothstep(30, 44, h));
    r = mix(r, 0.36 * rn, rock); g = mix(g, 0.34 * rn, rock); b = mix(b, 0.31 * rn, rock);
    // Snow caps on the highest peaks.
    const snow = smoothstep(50, 58, h) * smoothstep(0.5, 0.8, ny);
    r = mix(r, 0.85, snow); g = mix(g, 0.87, snow); b = mix(b, 0.9, snow);
    colors[i * 3] = clamp(r, 0, 1);
    colors[i * 3 + 1] = clamp(g, 0, 1);
    colors[i * 3 + 2] = clamp(b, 0, 1);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detailTex, roughness: 0.95, metalness: 0 });
  if (surf) {
    // Procedural maps: colour noise, normal bumps and a roughness variation across the ground.
    for (const m of [surf.map, surf.normalMap, surf.roughnessMap]) m.repeat.set(WORLD_SIZE / 12, WORLD_SIZE / 12);
    mat.map = surf.map;
    mat.normalMap = surf.normalMap;
    mat.normalScale.set(0.6, 0.6);
    mat.roughnessMap = surf.roughnessMap;
    mat.roughness = 1;
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
