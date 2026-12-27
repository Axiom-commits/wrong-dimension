import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CITY, ROADS_X, ROADS_Z, HALF_ROAD, EDGE, blockIntervals, inCity } from './cityLayout.js';
import { rng } from './noise.js';
import { createCharacter, CharacterAnimator } from './character.js';

// Original city district: a 4x4 block grid with a central plaza, buildings, traffic lights, cars and pedestrians.
const CYCLE = 16; // traffic light cycle, seconds
const LANE = 2.4; // car offset from the road centreline
const KERB = HALF_ROAD + 1.5; // pedestrian line, 6.5 m from a road centre
const TONES = [0xd8d2c8, 0x9aa5b0, 0xc2ad94, 0x7d8a96, 0xe6e1d6];
const SIGN_COLORS = [0xff3b7a, 0x35e0ff, 0xffd23f, 0x7dff6a, 0xff7a2f];
const LIGHT = { g: 0x2ee86b, a: 0xffb020, r: 0xff2a2a };
const SKIN = ['#f1c7a5', '#c68c62', '#8d5a3b', '#5a3a28'];
const HAIR = ['#1a1410', '#4a2e1c', '#b8862f', '#6b6b6b', '#2a2a35'];
const JACKETS = ['#2f4f6f', '#7a2e2e', '#3b6b43', '#c9a227', '#444a52', '#e8e1d4', '#6a3f7a'];
const PANTS = ['#2b2f3a', '#4a4236', '#1f2d3d', '#383838'];

const pick = (R, arr) => arr[Math.floor(R() * arr.length)];
const phaseOf = (t) => ((t % CYCLE) + CYCLE) % CYCLE;
// Vertical traffic (cars travelling along z): green 0-7, amber 7-8, red 8-16.
const vertState = (p) => (p < 7 ? 'g' : p < 8 ? 'a' : 'r');
// Horizontal traffic (cars travelling along x): red 0-8, green 8-15, amber 15-16.
const horizState = (p) => (p < 8 ? 'r' : p < 15 ? 'g' : p < 16 ? 'a' : 'r');

// Box whose 0..1 UVs tile every 4 m, so one window texture covers the facade at real scale.
function boxAt(w, h, d, x, y, z, tile = false) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (tile) {
    const uv = g.attributes.uv;
    const spans = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x,-x,+y,-y,+z,-z faces
    for (let f = 0; f < 6; f++) {
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        uv.setXY(i, uv.getX(i) * spans[f][0] / 4, uv.getY(i) * spans[f][1] / 4);
      }
    }
  }
  return g.translate(x, y, z);
}

function cylAt(r1, r2, h, x, y, z) {
  return new THREE.CylinderGeometry(r1, r2, h, 8).translate(x, y, z);
}

function paint(g, hex) {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function windowTextures() {
  const S = 256, cell = S / 2, W = 56, H = 78;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
  const cc = mk(), ec = mk();
  const c = cc.getContext('2d'), e = ec.getContext('2d');
  c.fillStyle = '#e8e8e8'; c.fillRect(0, 0, S, S);
  e.fillStyle = '#000000'; e.fillRect(0, 0, S, S);
  const r = rng(77);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 2; col++) {
      const x = col * cell + (cell - W) / 2, y = row * cell + (cell - H) / 2;
      const g = c.createLinearGradient(0, y, 0, y + H);
      g.addColorStop(0, '#4a6378');
      g.addColorStop(1, '#15212c');
      c.fillStyle = g; c.fillRect(x, y, W, H);
      c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(x, y + H * 0.5, W, 3);
      c.fillStyle = 'rgba(255,255,255,0.25)'; c.fillRect(x + W / 2, y, 2, H);
      if (r() < 0.5) {
        e.fillStyle = r() < 0.75 ? '#ffd58a' : '#bfe6ff';
        e.fillRect(x, y, W, H);
      }
    }
  }
  const tex = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  return { map: tex(cc), emissive: tex(ec) };
}

function makeCarFactory() {
  const body = new THREE.BoxGeometry(1.9, 0.7, 4.3).translate(0, 0.8, 0);
  const cabin = new THREE.BoxGeometry(1.6, 0.6, 2.2).translate(0, 1.35, -0.2);
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12).rotateZ(Math.PI / 2);
  const lightGeo = new THREE.BoxGeometry(0.4, 0.14, 0.06);
  const glass = new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.15, metalness: 0.4 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x440000, emissive: 0xff1a1a, emissiveIntensity: 1.2 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x888888, emissive: 0xfff4d6, emissiveIntensity: 0.2 });
  const make = (R) => {
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(R(), 0.45 + R() * 0.4, 0.25 + R() * 0.35), roughness: 0.35, metalness: 0.3,
    });
    g.add(new THREE.Mesh(body, paint), new THREE.Mesh(cabin, glass));
    for (const x of [-0.85, 0.85]) {
      for (const z of [-1.4, 1.4]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(x, 0.36, z);
        g.add(w);
      }
    }
    for (const x of [-0.62, 0.62]) {
      const t = new THREE.Mesh(lightGeo, tailMat); t.position.set(x, 0.85, -2.17); g.add(t);
      const h = new THREE.Mesh(lightGeo, headMat); h.position.set(x, 0.85, 2.17); g.add(h);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  };
  return { make, headMat };
}

export function buildCity(scene, q, seed, concreteSurf = null) {
  const R = rng(seed + 303);
  const { cx, cz, hw, hd, ground } = CITY;
  const colliders = [];
  const wt = windowTextures();
  const B = {
    asphalt: [], lines: [], walk: [], poles: [], lampHeads: [], signs: [], stone: [], beacon: [], garage: [],
    tone: TONES.map(() => []),
  };

  // ---- Roads, lane markings, sidewalks, lamps and traffic poles ----
  ROADS_X.forEach((X) => B.asphalt.push(new THREE.PlaneGeometry(CITY.roadW, 2 * hd).rotateX(-Math.PI / 2).translate(cx + X, ground + 0.03, cz)));
  ROADS_Z.forEach((Z) => B.asphalt.push(new THREE.PlaneGeometry(2 * hw, CITY.roadW).rotateX(-Math.PI / 2).translate(cx, ground + 0.03, cz + Z)));

  const crossZ = ROADS_Z.map((Z) => cz + Z), crossX = ROADS_X.map((X) => cx + X);
  ROADS_X.forEach((X) => {
    for (let z = cz - hd + 3; z < cz + hd - 2; z += 6) {
      if (crossZ.some((c) => Math.abs(z - c) < 8)) continue;
      B.lines.push(boxAt(0.18, 0.02, 3, cx + X, ground + 0.05, z));
    }
  });
  ROADS_Z.forEach((Z) => {
    for (let x = cx - hw + 3; x < cx + hw - 2; x += 6) {
      if (crossX.some((c) => Math.abs(x - c) < 8)) continue;
      B.lines.push(boxAt(3, 0.02, 0.18, x, ground + 0.05, cz + Z));
    }
  });

  const segZ = blockIntervals(cz, ROADS_Z, hd, HALF_ROAD);
  const segX = blockIntervals(cx, ROADS_X, hw, HALF_ROAD);
  const walkways = [];
  for (const X of ROADS_X) {
    for (const side of [-1, 1]) {
      const c = cx + X + side * KERB;
      for (const [a, b] of segZ) {
        B.walk.push(boxAt(3, 0.16, b - a, c, ground + 0.08, (a + b) / 2));
        walkways.push({ axis: 'z', c, a, b });
        for (let p = a + 5; p <= b - 5; p += 20) {
          const lx = cx + X + side * (KERB + 0.9);
          B.poles.push(cylAt(0.1, 0.12, 5.4, lx, ground + 2.7, p));
          B.lampHeads.push(boxAt(0.5, 0.14, 0.5, lx, ground + 5.45, p));
        }
      }
    }
  }
  for (const Z of ROADS_Z) {
    for (const side of [-1, 1]) {
      const c = cz + Z + side * KERB;
      for (const [a, b] of segX) {
        B.walk.push(boxAt(b - a, 0.16, 3, (a + b) / 2, ground + 0.08, c));
        walkways.push({ axis: 'x', c, a, b });
        for (let p = a + 5; p <= b - 5; p += 20) {
          const lz = cz + Z + side * (KERB + 0.9);
          B.poles.push(cylAt(0.1, 0.12, 5.4, p, ground + 2.7, lz));
          B.lampHeads.push(boxAt(0.5, 0.14, 0.5, p, ground + 5.45, lz));
        }
      }
    }
  }
  const usable = walkways.filter((w) => w.b - w.a > 6);

  // Traffic signals: one pole per intersection, two heads whose colour follows the shared cycle.
  const heads = [];
  const headGeo = new THREE.SphereGeometry(0.2, 10, 8);
  ROADS_X.forEach((X) => ROADS_Z.forEach((Z) => {
    const px = cx + X + 6.8, pz = cz + Z + 6.8;
    B.poles.push(cylAt(0.09, 0.11, 4.9, px, ground + 2.45, pz));
    for (const [axis, ox, oz] of [['z', -0.45, 0], ['x', 0, -0.45]]) {
      const mat = new THREE.MeshBasicMaterial({ color: LIGHT.r });
      const m = new THREE.Mesh(headGeo, mat);
      m.position.set(px + ox, ground + 5.0, pz + oz);
      scene.add(m);
      heads.push({ mat, axis });
    }
  }));

  // Central plaza with a glowing beacon.
  B.stone.push(new THREE.CylinderGeometry(9, 9, 0.08, 36).translate(cx, ground + 0.05, cz));
  B.beacon.push(new THREE.CylinderGeometry(0.5, 0.7, 12, 12).translate(cx, ground + 6, cz));
  B.beacon.push(new THREE.TorusGeometry(2.2, 0.12, 8, 24).rotateX(Math.PI / 2).translate(cx, ground + 1, cz));
  colliders.push({ x: cx, z: cz, r: 0.7 });

  // ---- Buildings ----
  const xBlocks = blockIntervals(cx, ROADS_X, hw, EDGE);
  const zBlocks = blockIntervals(cz, ROADS_Z, hd, EDGE);
  xBlocks.forEach(([x0, x1], ix) => zBlocks.forEach(([z0, z1], iz) => {
    if (ix === 2 && iz === 2) return; // central plaza block
    if (ix === 1 && iz === 0) return; // garage lot, built below
    const bw = x1 - x0, bd = z1 - z0;
    const nx = Math.max(1, Math.round(bw / 14)), nz = Math.max(1, Math.round(bd / 14));
    const lw = bw / nx, ld = bd / nz;
    for (let a = 0; a < nx; a++) {
      for (let b = 0; b < nz; b++) {
        if (R() < 0.08) continue; // vacant lot
        const x = x0 + lw * (a + 0.5), z = z0 + ld * (b + 0.5);
        const w = lw - 2.2 - R() * 1.2, d = ld - 2.2 - R() * 1.2;
        const dist = Math.hypot(x - cx, z - cz);
        const r = R();
        let h, kind;
        if (dist < 48 && r < 0.75) { h = 40 + R() * 38; kind = 'tower'; }
        else if (r < 0.3) { h = 6 + R() * 3; kind = 'shop'; }
        else { h = 12 + R() * 22; kind = 'block'; }
        const tone = Math.floor(R() * TONES.length);
        B.tone[tone].push(boxAt(w, h, d, x, ground + h / 2, z, true));
        colliders.push({ box: true, x, z, hx: w / 2, hz: d / 2 });
        if (kind === 'tower' && R() < 0.7) {
          B.tone[tone].push(boxAt(w * 0.6, 7, d * 0.6, x, ground + h + 3.5, z, true));
        }
        if (kind === 'shop') {
          const sc = SIGN_COLORS[Math.floor(R() * SIGN_COLORS.length)];
          B.signs.push(paint(boxAt(w * 0.7, 1.2, 0.2, x, ground + 4.2, z + d / 2 + 0.1), sc));
        }
      }
    }
  }));

  // ---- Garage: a fixed building on block (1,0). The front point is where the player interacts. ----
  const gx = cx - 35, gz = cz - 70;
  B.garage.push(boxAt(16, 7, 12, gx, ground + 3.5, gz));
  B.poles.push(boxAt(9, 4.8, 0.1, gx, ground + 2.4, gz + 6.07)); // roller door
  B.signs.push(paint(boxAt(10, 1.4, 0.2, gx, ground + 6.2, gz + 6.1), 0xffd23f));
  colliders.push({ box: true, x: gx, z: gz, hx: 8, hz: 6 });
  const garage = { x: gx, z: gz, fx: gx, fz: gz + 9 };

  // ---- Shop: a small brick building on block (3,1), with a door point for the SHOP action. ----
  const sx = cx - 35, sz = cz; // block (1,2): clear of roads, garage, NPC homes and the plaza (checked)
  B.garage.push(boxAt(14, 6, 10, sx, ground + 3, sz));
  B.signs.push(paint(boxAt(9, 1.3, 0.2, sx, ground + 6.4, sz + 5.1), 0xff7a2f));
  colliders.push({ box: true, x: sx, z: sz, hx: 7, hz: 5 });
  const shop = { x: sx, z: sz + 7 };

  // ---- Parked cars along both kerbs, mid-block so they clear the junctions ----
  const parking = [];
  ROADS_X.forEach((X) => {
    for (const side of [-1, 1]) {
      for (const [a, b] of segZ) {
        if (b - a < 14) continue;
        parking.push({ x: cx + X + side * 4.3, z: (a + b) / 2, theta: 0 });
      }
    }
  });
  ROADS_Z.forEach((Z) => {
    for (const side of [-1, 1]) {
      for (const [a, b] of segX) {
        if (b - a < 14) continue;
        parking.push({ x: (a + b) / 2, z: cz + Z + side * 4.3, theta: Math.PI / 2 });
      }
    }
  });
  for (let i = parking.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [parking[i], parking[j]] = [parking[j], parking[i]];
  }

  // ---- Materials and merged meshes (a few draw calls for the whole district) ----
  const toneMats = TONES.map((c) => new THREE.MeshStandardMaterial({
    map: wt.map, emissiveMap: wt.emissive, emissive: 0xffe0a0, emissiveIntensity: 0.05,
    color: c, roughness: 0.65, metalness: 0.05,
    normalMap: concreteSurf ? concreteSurf.normalMap : null,
    roughnessMap: concreteSurf ? concreteSurf.roughnessMap : null,
  }));
  const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.92 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.6 });
  const walkMat = new THREE.MeshStandardMaterial({ color: 0x9b9891, roughness: 0.9 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xc9c3b6, roughness: 0.85 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2f343b, roughness: 0.6, metalness: 0.5 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff2d0, emissive: 0xffd27a, emissiveIntensity: 0.15 });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0x0b3340, emissive: 0x35e0ff, emissiveIntensity: 1.6 });
  const signMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const garageMat = new THREE.MeshStandardMaterial({ color: 0x8d8f93, roughness: 0.9 });

  const addMerged = (geos, mat, cast = false) => {
    if (!geos.length) return null;
    const g = mergeGeometries(geos, false);
    if (!g) throw new Error('city geometry merge failed: attribute mismatch');
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  addMerged(B.asphalt, asphaltMat);
  addMerged(B.lines, lineMat);
  addMerged(B.walk, walkMat);
  addMerged(B.stone, stoneMat);
  addMerged(B.poles, poleMat, q.shadows);
  addMerged(B.lampHeads, lampMat);
  addMerged(B.beacon, beaconMat);
  addMerged(B.garage, garageMat, q.shadows);
  addMerged(B.signs, signMat);
  B.tone.forEach((geos, i) => addMerged(geos, toneMats[i], q.shadows));

  // ---- Cars on the grid ----
  const carFactory = makeCarFactory();
  const cars = [];
  function spawnCar(car, atEdge) {
    car.axis = R() < 0.5 ? 'z' : 'x';
    car.dir = R() < 0.5 ? 1 : -1;
    const sgn = car.dir;
    const offs = car.axis === 'z' ? ROADS_X : ROADS_Z;
    const X = offs[Math.floor(R() * offs.length)];
    car.c = car.axis === 'z' ? cx + X - sgn * LANE : cz + X + sgn * LANE;
    const tBase = car.axis === 'z' ? cz : cx;
    const half = car.axis === 'z' ? hd : hw;
    const lo = tBase - half - 12, hi = tBase + half + 12;
    car.u = atEdge ? (sgn > 0 ? lo : hi) : lo + R() * (hi - lo);
    car.vmax = 9 + R() * 4;
    car.v = car.vmax * 0.9;
  }
  for (let k = 0; k < q.cars; k++) {
    const car = { group: carFactory.make(R) };
    scene.add(car.group);
    spawnCar(car, false);
    cars.push(car);
  }

  function updateCars(dt, t) {
    const p = phaseOf(t);
    for (const car of cars) {
      const tBase = car.axis === 'z' ? cz : cx;
      const half = car.axis === 'z' ? hd : hw;
      const lo = tBase - half - 12, hi = tBase + half + 12;
      if (car.u < lo - 2 || car.u > hi + 2) spawnCar(car, true);

      const sp = car.dir;
      let target = car.vmax;
      // Keep a gap to the car ahead in the same lane.
      for (const o of cars) {
        if (o === car || o.axis !== car.axis || o.dir !== sp || Math.abs(o.c - car.c) > 0.1) continue;
        const gap = (o.u - car.u) * sp - 5.2;
        if (gap > -0.5 && gap < 14) target = Math.min(target, Math.max(0, gap * 0.9));
      }
      // Stop behind the stop line at a red light.
      const st = car.axis === 'z' ? vertState(p) : horizState(p);
      if (st === 'r') {
        for (const off of car.axis === 'z' ? ROADS_Z : ROADS_X) {
          const stop = tBase + off - sp * (HALF_ROAD + 1.2);
          const gap = (stop - car.u) * sp;
          if (gap < -0.3 || gap > 30) continue;
          target = Math.min(target, gap < 0.6 ? 0 : Math.sqrt(2 * 5.5 * gap));
        }
      }
      const rate = target > car.v ? 2.0 : 7;
      car.v += (target - car.v) * Math.min(1, dt * rate);
      car.u += sp * car.v * dt;
      const g = car.group;
      if (car.axis === 'z') {
        g.position.set(car.c, ground, car.u);
        g.rotation.y = sp > 0 ? 0 : Math.PI;
      } else {
        g.position.set(car.u, ground, car.c);
        g.rotation.y = sp > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
    }
  }

  // ---- Pedestrians walking the sidewalks between crossings ----
  const peds = [];
  const pickTarget = (pd) => {
    const lo = pd.w.a + 1.5, hi = pd.w.b - 1.5;
    return lo + R() * (hi - lo);
  };
  for (let k = 0; k < q.peds; k++) {
    const gender = R() < 0.5 ? 'male' : 'female';
    const model = createCharacter({
      gender,
      hairStyle: gender === 'female' ? 'long' : (R() < 0.5 ? 'short' : 'bun'),
      skin: pick(R, SKIN), hair: pick(R, HAIR), jacket: pick(R, JACKETS), pants: pick(R, PANTS),
      shoes: '#1d1c1b',
    });
    scene.add(model.root);
    const w = usable[Math.floor(R() * usable.length)];
    const pd = {
      root: model.root, anim: new CharacterAnimator(model.rig), w,
      p: w.a + R() * (w.b - w.a), target: 0, dir: 1, speed: 1.1 + R() * 0.5, wait: R() * 3,
    };
    pd.target = pickTarget(pd);
    peds.push(pd);
  }

  function updatePeds(dt) {
    for (const pd of peds) {
      let moving = false;
      if (pd.wait > 0) {
        pd.wait -= dt;
      } else {
        const d = pd.target - pd.p;
        const step = pd.speed * dt;
        if (Math.abs(d) <= step) {
          pd.p = pd.target;
          pd.wait = 1 + R() * 4;
          pd.target = pickTarget(pd);
        } else {
          pd.dir = d > 0 ? 1 : -1;
          pd.p += pd.dir * step;
          moving = true;
        }
      }
      const w = pd.w;
      if (w.axis === 'z') {
        pd.root.position.set(w.c, ground, pd.p);
        pd.root.rotation.y = pd.dir > 0 ? 0 : Math.PI;
      } else {
        pd.root.position.set(pd.p, ground, w.c);
        pd.root.rotation.y = pd.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
      pd.anim.update(dt, moving ? pd.speed / 4.2 : 0, true);
    }
  }

  // ---- Shard spots (ids are assigned by the caller) ----
  const shardSpots = [{ x: cx - 4, y: ground + 2.2, z: cz - 4 }];
  ROADS_X.forEach((X, k) => shardSpots.push({ x: cx + X - 6.5, y: ground + 1.4, z: cz + ROADS_Z[k] - 6.5 }));

  const beaconLightUpdate = (t) => { beaconMat.emissiveIntensity = 1.6 + Math.sin(t * 2) * 0.5; };

  function update(dt, t, dayF) {
    const night = 1 - dayF;
    toneMats.forEach((m) => { m.emissiveIntensity = 0.03 + night * 0.85; });
    lampMat.emissiveIntensity = 0.15 + night * 2.4;
    carFactory.headMat.emissiveIntensity = 0.1 + night * 2.5;
    beaconLightUpdate(t);
    const p = phaseOf(t);
    const vc = LIGHT[vertState(p)], hc = LIGHT[horizState(p)];
    for (const h of heads) h.mat.color.setHex(h.axis === 'z' ? vc : hc);
    updateCars(dt, t);
    updatePeds(dt);
  }

  function zoneName(x, z) {
    if (!inCity(x, z)) return null;
    const d = Math.hypot(x - cx, z - cz);
    return d < 14 ? 'City · Central plaza' : d < 45 ? 'City · Downtown' : 'City · Residential';
  }

  return {
    colliders,
    shardSpots,
    plaza: { x: cx, z: cz, groundY: ground },
    garage,
    shop,
    parking,
    update,
    zoneName,
    counts: { cars: cars.length, peds: peds.length, lights: heads.length / 2 },
  };
}
