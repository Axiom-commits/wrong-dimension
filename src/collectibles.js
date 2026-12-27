import * as THREE from 'three';
import { heightAt, WORLD_SIZE } from './terrain.js';
import { rng } from './noise.js';
import { inCity } from './cityLayout.js';

// Ember shards: glowing collectibles. Each has a stable id so collected shards persist across saves.
let shardGeo = null;
let shardMat = null;

function shardAssets() {
  if (!shardGeo) {
    shardGeo = new THREE.OctahedronGeometry(0.2, 0);
    shardMat = new THREE.MeshStandardMaterial({
      color: 0x9ff7ff, emissive: 0x3ad8ff, emissiveIntensity: 1.6, roughness: 0.2,
    });
  }
  return { geo: shardGeo, mat: shardMat };
}

export function makeShard(scene, id, x, y, z, phase = id * 0.7) {
  const { geo, mat } = shardAssets();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  return { id, mesh, base: y, phase };
}

export function createCollectibles(scene, count, seed) {
  const R = rng(seed + 99);
  const half = WORLD_SIZE / 2 - 40;
  const items = [];
  for (let t = 0; t < count * 60 && items.length < count; t++) {
    const x = (R() * 2 - 1) * half, z = (R() * 2 - 1) * half;
    if (Math.hypot(x, z) < 18) continue;
    if (inCity(x, z, 4)) continue;
    const y = heightAt(x, z);
    if (y < 1) continue;
    const base = y + 1.1 + R() * 0.6;
    const phase = R() * Math.PI * 2;
    items.push(makeShard(scene, items.length, x, base, z, phase));
  }
  return items;
}

export function updateCollectibles(items, t) {
  for (const it of items) {
    if (!it.mesh.visible) continue;
    it.mesh.rotation.y = t * 1.6 + it.phase;
    it.mesh.position.y = it.base + Math.sin(t * 2 + it.phase) * 0.12;
  }
}
