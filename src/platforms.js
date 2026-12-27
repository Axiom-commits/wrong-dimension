import * as THREE from 'three';
import { hash2 } from './noise.js';
import { heightAt } from './terrain.js';
import { makeShard } from './collectibles.js';

// Sky Isles: floating islands above the forest. Stand in a lift column (glowing beam beside each island)
// to rise, then step onto the island. Bridges, a temple, waterfalls and hidden shards sit on the islands.
const SPECS = [
  { name: 'Temple Isle', x: 70, z: -60, y: 34, r: 15, depth: 18, temple: true },
  { name: 'Bridge Isle', x: 110, z: -20, y: 46, r: 11, depth: 14 },
  { name: 'Grove Isle', x: 40, z: 40, y: 28, r: 9, depth: 10, grove: 9 },
  { name: 'Falls Isle', x: -30, z: -90, y: 52, r: 13, depth: 16, falls: 2.2 },
  { name: 'Hidden Isle', x: -80, z: 30, y: 40, r: 10, depth: 12, falls: 0.6 },
];

const STEP = 0.45;                 // how far up a surface can be and still count as "under your feet"
const LIFT_TRIGGER2 = 1.8 * 1.8;   // squared radius of a lift column

// Soft vertical streaks, used for waterfalls and lift beams.
function streakTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(64, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 64; x++) {
      const s = hash2(x, 0, 41);
      const v = 0.35 + 0.65 * hash2(x, y >> 3, 43) * (0.6 + 0.4 * s);
      const o = (y * 64 + x) * 4;
      img.data[o] = 255; img.data[o + 1] = 255; img.data[o + 2] = 255;
      img.data[o + 3] = Math.round(255 * v * (0.5 + 0.5 * s));
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

class SkyPlatforms {
  constructor() {
    this.discs = [];      // walkable round tops: { x, z, r2, top, name? }
    this.bridges = [];    // walkable planks between two islands
    this.lifts = [];      // lift columns: { x, z, top }
    this.streaks = [];    // animated textures: { tex, speed }
    this.shardSpots = []; // { x, y, z }
  }

  // Highest walkable surface under (x, z) that is reachable from height y. -Infinity if none.
  groundAt(x, z, y) {
    let best = -Infinity;
    const lim = y + STEP;
    for (const d of this.discs) {
      const dx = x - d.x, dz = z - d.z;
      if (dx * dx + dz * dz < d.r2 && d.top <= lim && d.top > best) best = d.top;
    }
    for (const b of this.bridges) {
      const rx = x - b.ax, rz = z - b.az;
      const t = rx * b.ux + rz * b.uz;
      if (t < 0 || t > b.L) continue;
      const px = rx - b.ux * t, pz = rz - b.uz * t;
      if (px * px + pz * pz > b.w2) continue;
      const top = b.ya + (b.yb - b.ya) * (t / b.L) + 0.07;
      if (top <= lim && top > best) best = top;
    }
    return best;
  }

  // Vertical speed the player is pulled toward while inside a lift column, or null when no lift applies.
  liftTarget(x, z, y) {
    for (const l of this.lifts) {
      const dx = x - l.x, dz = z - l.z;
      if (dx * dx + dz * dz < LIFT_TRIGGER2 && y < l.top) return Math.min(9, (l.top - y) * 3);
    }
    return null;
  }

  // Island name when standing on an island top, else null.
  nameAt(x, z, y) {
    const g = heightAt(x, z);
    for (const d of this.discs) {
      if (!d.name) continue;
      const dx = x - d.x, dz = z - d.z;
      if (dx * dx + dz * dz < d.r2 && Math.abs(d.top - y) < 1.2 && d.top > g + 3) return d.name;
    }
    return null;
  }

  update(t) {
    for (const s of this.streaks) s.tex.offset.y = -t * s.speed;
  }
}

function islandBody(spec, i) {
  const N = 16, pts = [];
  for (let k = N; k >= 0; k--) {
    const t = k / N;
    const r = k === 0 ? spec.r : spec.r * Math.pow(1 - t, 0.7) * (0.94 + 0.12 * hash2(k, i, 13));
    const y = spec.y - spec.depth * Math.pow(t, 1.15) * (0.92 + 0.16 * hash2(k, i, 29));
    pts.push(new THREE.Vector2(Math.max(r, 0.0001), y));
  }
  const geo = new THREE.LatheGeometry(pts, 28);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let v = 0; v < pos.count; v++) {
    const depthT = (spec.y - pos.getY(v)) / spec.depth;
    const n = hash2(Math.round(pos.getX(v) * 10), Math.round(pos.getZ(v) * 10), 61);
    const e = Math.max(0, 1 - depthT * 4); // earth and grass band just under the top
    const k2 = 0.85 + 0.3 * n;
    col[v * 3] = (0.38 * (1 - e) + 0.24 * e) * k2;
    col[v * 3 + 1] = (0.36 * (1 - e) + 0.36 * e) * k2;
    col[v * 3 + 2] = (0.32 * (1 - e) + 0.16 * e) * k2;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildBridge(scene, a, b, P, plankMat, railMat) {
  const dx = b.x - a.x, dz = b.z - a.z, D = Math.hypot(dx, dz);
  const ux = dx / D, uz = dz / D;
  const s = a.r - 0.8, e = D - (b.r - 0.8);
  const L = e - s;
  const ax = a.x + ux * s, az = a.z + uz * s;
  const bx = a.x + ux * e, bz = a.z + uz * e;
  const ya = a.y, yb = b.y;
  const dir = new THREE.Vector3(ux * L, yb - ya, uz * L).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);

  const n = Math.floor(L / 0.8);
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 2.0), plankMat);
    plank.position.set(ax + (bx - ax) * t, ya + (yb - ya) * t, az + (bz - az) * t);
    plank.quaternion.copy(q);
    plank.castShadow = true;
    plank.receiveShadow = true;
    scene.add(plank);
  }
  const mx = (ax + bx) / 2, my = (ya + yb) / 2, mz = (az + bz) / 2;
  const railLen = Math.hypot(L, yb - ya);
  const px = -uz, pz = ux;
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(railLen, 0.1, 0.1), railMat);
    rail.position.set(mx + px * side * 1.0, my + 1.0, mz + pz * side * 1.0);
    rail.quaternion.copy(q);
    rail.castShadow = true;
    scene.add(rail);
  }
  P.bridges.push({ ax, az, ux, uz, L, ya, yb, w2: 1.1 * 1.1 });
  P.shardSpots.push({ x: mx, y: my + 1.3, z: mz });
}

export function buildSkyIslands(scene) {
  const P = new SkyPlatforms();
  const base = streakTexture();
  const streak = (speed, repeatY) => {
    const t = base.clone();
    t.repeat.set(1, repeatY);
    t.needsUpdate = true;
    P.streaks.push({ tex: t, speed });
    return t;
  };

  const grassMat = new THREE.MeshStandardMaterial({ color: 0x5f8f3e, roughness: 1 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4330, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f5e34, roughness: 0.85, flatShading: true });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd9d1bf, roughness: 0.8 });
  const plankMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.9 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x3e2c1a, roughness: 0.9 });

  SPECS.forEach((spec, i) => {
    scene.add(islandBody(spec, i));

    const top = new THREE.Mesh(new THREE.CircleGeometry(spec.r - 0.05, 48).rotateX(-Math.PI / 2), grassMat);
    top.position.set(spec.x, spec.y + 0.02, spec.z);
    top.receiveShadow = true;
    scene.add(top);

    P.discs.push({ x: spec.x, z: spec.z, r2: (spec.r - 0.15) ** 2, top: spec.y, name: spec.name });

    if (spec.grove) {
      for (let k = 0; k < spec.grove; k++) {
        const ang = hash2(k, i, 71) * Math.PI * 2;
        const rad = spec.r * 0.7 * Math.sqrt(hash2(k, i, 73));
        const sc = 0.8 + 0.5 * hash2(k, i, 79);
        const tx = spec.x + Math.cos(ang) * rad, tz = spec.z + Math.sin(ang) * rad;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * sc, 0.18 * sc, 2.2 * sc, 6), trunkMat);
        trunk.position.set(tx, spec.y + 1.1 * sc, tz);
        const crown = new THREE.Mesh(new THREE.ConeGeometry(1.2 * sc, 2.6 * sc, 7), leafMat);
        crown.position.set(tx, spec.y + 3.0 * sc, tz);
        trunk.castShadow = crown.castShadow = true;
        scene.add(trunk, crown);
      }
    }

    if (spec.temple) {
      const b1 = new THREE.Mesh(new THREE.CylinderGeometry(8, 8.3, 0.4, 32), stoneMat);
      b1.position.set(spec.x, spec.y + 0.2, spec.z);
      const b2 = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.2, 0.4, 32), stoneMat);
      b2.position.set(spec.x, spec.y + 0.6, spec.z);
      b1.receiveShadow = b2.receiveShadow = true;
      scene.add(b1, b2);
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 4.5, 12), stoneMat);
        col.position.set(spec.x + Math.cos(ang) * 6.5, spec.y + 0.4 + 2.25, spec.z + Math.sin(ang) * 6.5);
        col.castShadow = true;
        scene.add(col);
      }
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.6, 0.45, 8), stoneMat);
      roof.position.set(spec.x, spec.y + 5.1, spec.z);
      roof.castShadow = true;
      scene.add(roof);
      P.discs.push({ x: spec.x, z: spec.z, r2: (8 - 0.15) ** 2, top: spec.y + 0.4 });
      P.discs.push({ x: spec.x, z: spec.z, r2: (5 - 0.15) ** 2, top: spec.y + 0.8 });
      P.shardSpots.push({ x: spec.x, y: spec.y + 2.0, z: spec.z });
    } else {
      P.shardSpots.push({ x: spec.x + 4, y: spec.y + 1.4, z: spec.z });
    }

    if (spec.falls) {
      const dx = Math.cos(spec.falls), dz = Math.sin(spec.falls);
      const fallH = Math.min(spec.y - 3, 40);
      const wmat = new THREE.MeshBasicMaterial({
        map: streak(1.6, fallH / 8), color: 0xe6f7ff, transparent: true, opacity: 0.6,
        depthWrite: false, side: THREE.DoubleSide,
      });
      const water = new THREE.Mesh(new THREE.PlaneGeometry(3.2, fallH), wmat);
      water.position.set(spec.x + dx * (spec.r + 0.15), spec.y - fallH / 2, spec.z + dz * (spec.r + 0.15));
      water.rotation.y = Math.atan2(dx, dz);
      scene.add(water);
    }

    // Lift column beside the island, outside its rim, so the player rises next to the rock.
    const ang = i * 1.3 + 0.4;
    const cx = spec.x + Math.cos(ang) * (spec.r + 1.8);
    const cz = spec.z + Math.sin(ang) * (spec.r + 1.8);
    const liftTop = spec.y + 1.2;
    const groundY = Math.min(heightAt(cx, cz), liftTop - 2);
    const h = liftTop - groundY;
    const lmat = new THREE.MeshBasicMaterial({
      map: streak(0.6, h / 6), color: 0x9ff3ff, transparent: true, opacity: 0.22,
      depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, h, 18, 1, true), lmat);
    beam.position.set(cx, (groundY + liftTop) / 2, cz);
    scene.add(beam);
    P.lifts.push({ x: cx, z: cz, top: liftTop });
  });

  buildBridge(scene, SPECS[0], SPECS[1], P, plankMat, railMat);

  // Make the shard list stable: one per spot, after the forest shards.
  return P;
}

// Creates the shard meshes for the island spots. Ids start at firstId.
export function addIslandShards(scene, P, firstId, list) {
  P.shardSpots.forEach((s, k) => list.push(makeShard(scene, firstId + k, s.x, s.y, s.z)));
}
