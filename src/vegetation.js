import * as THREE from 'three';
import { heightAt, WORLD_SIZE } from './terrain.js';
import { rng } from './noise.js';
import { inCity } from './cityLayout.js';

const HALF = WORLD_SIZE / 2 - 12;
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

function slopeAt(x, z) {
  const e = 1.0;
  const dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
  const dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
  return Math.hypot(dx, dz);
}

function findSpot(R, maxSlope, minDist) {
  for (let t = 0; t < 12; t++) {
    const x = (R() * 2 - 1) * HALF, z = (R() * 2 - 1) * HALF;
    if (Math.hypot(x, z) < minDist) continue;
    if (inCity(x, z, 6)) continue;
    if (slopeAt(x, z) > maxSlope) continue;
    return { x, y: heightAt(x, z), z };
  }
  return null;
}

// Pine silhouette as a single lathe profile with tiered branches.
function pineFoliageGeometry() {
  const pts = [new THREE.Vector2(0.001, 0.9)];
  for (let i = 0; i < 4; i++) {
    const y = 0.9 + i * 0.85;
    const R = 1.75 * (1 - i * 0.2);
    pts.push(new THREE.Vector2(R, y + 0.2));
    pts.push(new THREE.Vector2(R * 0.3, y + 0.75));
  }
  pts.push(new THREE.Vector2(0.001, 4.3));
  return new THREE.LatheGeometry(pts, 10);
}

// Builds the forest: instanced pines and broadleaf trees, boulders and wind-swayed grass.
// Trunks and boulders become circular colliders so the player can't walk through them.
export function buildVegetation(scene, q, seed, windU, rockSurf = null) {
  const R = rng(seed);
  const colliders = [];

  // ---- Trees ----
  const pines = [], broads = [];
  for (let i = 0; i < q.trees * 2 && pines.length + broads.length < q.trees; i++) {
    const spot = findSpot(R, 0.7, 16);
    if (!spot) continue;
    const t = {
      x: spot.x, y: spot.y, z: spot.z,
      s: 0.8 + R() * 0.6, yaw: R() * Math.PI * 2, tall: 0.9 + R() * 0.3,
    };
    if (R() < 0.6) {
      _c.setHSL(0.3 + R() * 0.05, 0.42, 0.13 + R() * 0.08); t.color = _c.clone(); pines.push(t);
    } else {
      _c.setHSL(0.22 + R() * 0.06, 0.5, 0.2 + R() * 0.1); t.color = _c.clone(); broads.push(t);
    }
    colliders.push({ x: t.x, z: t.z, r: 0.3 * t.s });
  }

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.95 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
  const broadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true });

  function placeTrees(list, trunkGeo, leafGeo, leafMat) {
    if (list.length === 0) return;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, list.length);
    for (const im of [trunks, leaves]) { im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; }
    list.forEach((t, i) => {
      _e.set(0, t.yaw, 0);
      _q.setFromEuler(_e);
      _p.set(t.x, t.y, t.z);
      _s.set(t.s, t.s * t.tall, t.s);
      _m.compose(_p, _q, _s);
      trunks.setMatrixAt(i, _m);
      leaves.setMatrixAt(i, _m);
      leaves.setColorAt(i, t.color);
    });
    trunks.instanceMatrix.needsUpdate = true;
    leaves.instanceMatrix.needsUpdate = true;
    leaves.instanceColor.needsUpdate = true;
    scene.add(trunks, leaves);
  }

  placeTrees(
    pines,
    new THREE.CylinderGeometry(0.1, 0.18, 2.6, 7).translate(0, 1.3, 0),
    pineFoliageGeometry(),
    pineMat,
  );
  placeTrees(
    broads,
    new THREE.CylinderGeometry(0.13, 0.22, 3.0, 7).translate(0, 1.5, 0),
    new THREE.IcosahedronGeometry(1.5, 1).scale(1, 0.85, 1).translate(0, 3.4, 0),
    broadMat,
  );

  // ---- Boulders ----
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: !rockSurf });
  if (rockSurf) {
    rockMat.map = rockSurf.map;
    rockMat.normalMap = rockSurf.normalMap;
    rockMat.normalScale.set(0.9, 0.9);
    rockMat.roughnessMap = rockSurf.roughnessMap;
    rockMat.roughness = 1;
  }
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, q.rocks);
  rocks.castShadow = true; rocks.receiveShadow = true; rocks.frustumCulled = false;
  let rockCount = 0;
  for (let i = 0; i < q.rocks * 2 && rockCount < q.rocks; i++) {
    const spot = findSpot(R, 2.2, 8);
    if (!spot) continue;
    const sx = 0.4 + R() * R() * 2.6;
    const sy = sx * (0.5 + R() * 0.5);
    _e.set(R() * 3, R() * 3, R() * 3);
    _q.setFromEuler(_e);
    _p.set(spot.x, spot.y + sy * 0.15, spot.z);
    _s.set(sx, sy, sx * (0.8 + R() * 0.4));
    _m.compose(_p, _q, _s);
    rocks.setMatrixAt(rockCount, _m);
    _c.setHSL(0.08 + R() * 0.04, 0.08 + R() * 0.08, 0.35 + R() * 0.2);
    rocks.setColorAt(rockCount, _c);
    if (sx > 0.9) colliders.push({ x: spot.x, z: spot.z, r: sx * 0.8 });
    rockCount++;
  }
  rocks.count = rockCount;
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  scene.add(rocks);

  // ---- Grass: thin triangular blades, swaying in the wind on the GPU ----
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.04, 0, 0, 0.04, 0, 0, 0.0, 1, 0.03], 3));
  blade.computeVertexNormals();
  const grassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
  grassMat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = windU;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float sway = sin(uWind * 1.8 + instanceMatrix[3].x * 0.45 + instanceMatrix[3].z * 0.3) * 0.18 * position.y;
      transformed.x += sway;
      transformed.z += sway * 0.4;`,
    );
  };
  const grass = new THREE.InstancedMesh(blade, grassMat, q.grass);
  grass.frustumCulled = false;
  let grassCount = 0;
  for (let i = 0; i < q.grass * 2 && grassCount < q.grass; i++) {
    const spot = findSpot(R, 0.9, 3);
    if (!spot) continue;
    _e.set(0, R() * Math.PI * 2, (R() - 0.5) * 0.3);
    _q.setFromEuler(_e);
    _p.set(spot.x, spot.y - 0.02, spot.z);
    const hgt = 0.35 + R() * 0.5;
    _s.set(0.9 + R() * 0.3, hgt, 0.9 + R() * 0.3);
    _m.compose(_p, _q, _s);
    grass.setMatrixAt(grassCount, _m);
    _c.setHSL(0.18 + R() * 0.06, 0.45, 0.25 + R() * 0.15);
    grass.setColorAt(grassCount, _c);
    grassCount++;
  }
  grass.count = grassCount;
  grass.instanceMatrix.needsUpdate = true;
  grass.instanceColor.needsUpdate = true;
  grass.receiveShadow = true;
  scene.add(grass);

  return { colliders, counts: { trees: pines.length + broads.length, rocks: rockCount, grass: grassCount } };
}

