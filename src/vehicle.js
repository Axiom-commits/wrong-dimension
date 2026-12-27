import * as THREE from 'three';
import { heightAt, WORLD_SIZE } from './terrain.js';

// Original vehicle set. Physics is a kinematic bicycle model with speed-scaled steering,
// slope drag, braking, reverse, and impact damage. There is no tyre slip model yet.
export const VEHICLE_TYPES = {
  sedan: { name: 'Sedan', maxSpeed: 34, accel: 6.5, brake: 12, maxSteer: 0.6, wheelbase: 2.6, half: 2.15, radius: 1.0, wheelR: 0.36 },
  suv: { name: 'SUV', maxSpeed: 30, accel: 5.6, brake: 11, maxSteer: 0.55, wheelbase: 2.8, half: 2.3, radius: 1.05, wheelR: 0.45 },
  truck: { name: 'Truck', maxSpeed: 26, accel: 3.8, brake: 9, maxSteer: 0.45, wheelbase: 4.2, half: 3.3, radius: 1.2, wheelR: 0.55 },
  offroad: { name: 'Buggy', maxSpeed: 26, accel: 6.2, brake: 10, maxSteer: 0.75, wheelbase: 2.3, half: 2.0, radius: 1.1, wheelR: 0.62 },
  bike: { name: 'Motorbike', maxSpeed: 38, accel: 8, brake: 10, maxSteer: 0.7, wheelbase: 1.4, half: 1.0, radius: 0.5, wheelR: 0.36 },
};

export const PAINTS = ['#b3202a', '#1f4e9c', '#e8e8e6', '#1c1d20', '#d9a520', '#3f7d4e'];

const SCORCH = new THREE.Color('#2a2622');
// Shared clear-coat setting: main.js sets CLEARCOAT.value from the quality preset.
export const CLEARCOAT = { value: 0 };
const LIMIT = WORLD_SIZE / 2 - 8;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

let shared = null;
function sharedMats() {
  if (!shared) {
    shared = {
      glass: new THREE.MeshStandardMaterial({ color: 0x1b2430, roughness: 0.12, metalness: 0.5 }),
      tyre: new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.9 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.6, metalness: 0.4 }),
      lamp: new THREE.MeshStandardMaterial({ color: 0x999999, emissive: 0xfff4d6, emissiveIntensity: 0.4 }),
      tail: new THREE.MeshStandardMaterial({ color: 0x440000, emissive: 0xff1a1a, emissiveIntensity: 0.9 }),
    };
  }
  return shared;
}

// Builds the model with local +Z as forward, so rotation.y = heading matches the physics.
function buildModel(type, colour) {
  const S = sharedMats();
  const spec = VEHICLE_TYPES[type];
  // Clear coat: a second glossy layer over the paint (MeshPhysicalMaterial). Strength comes from the quality preset.
  const paint = new THREE.MeshPhysicalMaterial({
    color: colour, roughness: 0.35, metalness: 0.35,
    clearcoat: CLEARCOAT.value, clearcoatRoughness: 0.08,
  });
  const g = new THREE.Group();
  const wheels = [];
  const add = (geo, m, x, y, z) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = true;
    g.add(o);
    return o;
  };
  const wheel = (x, z, r, w) => {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2), S.tyre);
    o.position.set(x, r, z);
    o.castShadow = true;
    g.add(o);
    wheels.push(o);
  };
  const H = spec.half, R = spec.wheelR;
  const lamps = (y, halfW) => {
    for (const x of [-halfW, halfW]) {
      add(new THREE.BoxGeometry(0.34, 0.14, 0.06), S.lamp, x, y, H + 0.02);
      add(new THREE.BoxGeometry(0.34, 0.14, 0.06), S.tail, x, y, -H - 0.02);
    }
  };

  switch (type) {
    case 'bike':
      add(new THREE.BoxGeometry(0.4, 0.45, 1.2), paint, 0, 0.62, 0.1);
      add(new THREE.BoxGeometry(0.32, 0.22, 0.7), S.trim, 0, 0.92, -0.35);
      add(new THREE.BoxGeometry(0.7, 0.06, 0.06), S.trim, 0, 1.12, 0.62);
      wheel(0, -0.75, R, 0.14);
      wheel(0, 0.75, R, 0.14);
      lamps(0.75, 0.12);
      break;
    case 'truck':
      add(new THREE.BoxGeometry(2.2, 1.5, 1.9), paint, 0, 1.1, 2.1);
      add(new THREE.BoxGeometry(2.0, 0.6, 0.05), S.glass, 0, 1.45, 3.05);
      add(new THREE.BoxGeometry(2.4, 2.1, 5.2), paint, 0, 1.45, -0.9);
      for (const z of [2.2, -1.2, -2.8]) for (const x of [-1.05, 1.05]) wheel(x, z, R, 0.4);
      lamps(1.2, 0.8);
      break;
    case 'suv':
      add(new THREE.BoxGeometry(2.0, 0.9, 4.6), paint, 0, 0.95, 0);
      add(new THREE.BoxGeometry(1.8, 0.75, 2.6), S.glass, 0, 1.8, -0.3);
      add(new THREE.BoxGeometry(1.6, 0.08, 2.4), S.trim, 0, 2.22, -0.3);
      for (const z of [-1.55, 1.55]) for (const x of [-0.95, 0.95]) wheel(x, z, R, 0.3);
      lamps(0.95, 0.7);
      break;
    case 'offroad':
      add(new THREE.BoxGeometry(1.9, 0.35, 3.2), paint, 0, 0.85, 0);
      add(new THREE.BoxGeometry(0.9, 0.5, 0.9), S.trim, 0, 1.2, -0.4);
      for (const x of [-0.8, 0.8]) for (const z of [-1.0, 1.0]) add(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6), S.trim, x, 1.55, z);
      for (const z of [-1.25, 1.25]) for (const x of [-1.05, 1.05]) wheel(x, z, R, 0.36);
      lamps(0.9, 0.7);
      break;
    default:
      add(new THREE.BoxGeometry(1.9, 0.7, 4.3), paint, 0, 0.8, 0);
      add(new THREE.BoxGeometry(1.6, 0.6, 2.2), S.glass, 0, 1.35, -0.2);
      for (const z of [-1.4, 1.4]) for (const x of [-0.85, 0.85]) wheel(x, z, R, 0.28);
      lamps(0.85, 0.6);
  }
  return { group: g, wheels, paint };
}

// Returns how far circle c is pushed out of obstacle o, or null when they don't overlap.
function separate(c, o) {
  if (o.box) {
    const qx = clamp(c.x, o.x - o.hx, o.x + o.hx), qz = clamp(c.z, o.z - o.hz, o.z + o.hz);
    const dx = c.x - qx, dz = c.z - qz, d = Math.hypot(dx, dz);
    if (d >= c.r) return null;
    if (d > 1e-4) return { nx: dx / d, nz: dz / d, depth: c.r - d };
    const ox = o.hx - Math.abs(c.x - o.x), oz = o.hz - Math.abs(c.z - o.z);
    if (ox < oz) return { nx: c.x >= o.x ? 1 : -1, nz: 0, depth: ox + c.r };
    return { nx: 0, nz: c.z >= o.z ? 1 : -1, depth: oz + c.r };
  }
  const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz), R = c.r + o.r;
  if (d >= R) return null;
  if (d > 1e-4) return { nx: dx / d, nz: dz / d, depth: R - d };
  return { nx: 1, nz: 0, depth: R };
}

export class Vehicle {
  constructor(scene, type, o = {}) {
    this.type = type;
    this.spec = VEHICLE_TYPES[type];
    if (!this.spec) throw new Error(`unknown vehicle type: ${type}`);
    this.colour = o.color || PAINTS[0];
    this.baseColour = new THREE.Color(this.colour);
    this.damage = o.damage || 0;
    this.owned = !!o.owned;
    this.x = o.x;
    this.z = o.z;
    this.theta = o.theta || 0;
    this.y = 0;
    this.v = 0;
    this.steer = 0;
    this.spin = 0;
    this.brakeHold = 0;
    this.touching = false;
    this.scene = scene;
    const m = buildModel(type, this.baseColour.clone());
    this.group = m.group;
    this.wheels = m.wheels;
    this.paint = m.paint;
    scene.add(this.group);
    this.refreshPaint();
    this.place();
  }

  setColour(hex) {
    this.colour = hex;
    this.baseColour.set(hex);
    this.refreshPaint();
  }

  refreshPaint() {
    this.paint.color.copy(this.baseColour).lerp(SCORCH, clamp(this.damage / 100, 0, 1) * 0.7);
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.paint.dispose();
  }

  forward() { return [Math.sin(this.theta), Math.cos(this.theta)]; }

  circleAt(k) {
    const [fx, fz] = this.forward();
    const off = (this.spec.half - this.spec.radius) * (k === 0 ? 1 : -1);
    return { x: this.x + fx * off, z: this.z + fz * off, r: this.spec.radius };
  }

  circles() { return [this.circleAt(0), this.circleAt(1)]; }

  // Sets position, ground height and slope tilt.
  place() {
    const [fx, fz] = this.forward();
    const rx = fz, rz = -fx; // right-hand vector
    this.y = heightAt(this.x, this.z);
    const hF = heightAt(this.x + fx * 1.5, this.z + fz * 1.5);
    const hB = heightAt(this.x - fx * 1.5, this.z - fz * 1.5);
    const hR = heightAt(this.x + rx, this.z + rz);
    const hL = heightAt(this.x - rx, this.z - rz);
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.set(-Math.atan2(hF - hB, 3), this.theta, Math.atan2(hR - hL, 2), 'YXZ');
  }

  // ctrl: { steer -1..1 (right positive), gas 0..1, brake 0..1 }. Returns impact speed on a new crash, else 0.
  update(dt, ctrl, statics, others) {
    const s = this.spec;
    const dmgK = 1 - 0.5 * clamp(this.damage / 100, 0, 1);
    const gas = clamp(ctrl.gas || 0, 0, 1);
    const brake = clamp(ctrl.brake || 0, 0, 1);
    this.brakeHold = brake > 0 ? this.brakeHold + dt : 0;

    const [fx, fz] = this.forward();
    const hF = heightAt(this.x + fx * 1.5, this.z + fz * 1.5);
    const hB = heightAt(this.x - fx * 1.5, this.z - fz * 1.5);
    const grade = clamp((hF - hB) / 3, -0.8, 0.8);

    const v = this.v;
    let a = 0;
    if (gas > 0 && v > -0.5) a += gas * s.accel * dmgK * Math.max(0, 1 - Math.pow(Math.max(v, 0) / s.maxSpeed, 2));
    else if (gas > 0) a += gas * s.brake; // pressing gas while reversing brakes the reverse
    if (brake > 0 && gas === 0) {
      if (v > 0.3) a -= brake * s.brake;
      else if (this.brakeHold > 0.5) {
        const rev = s.maxSpeed * 0.3;
        if (-v < rev) a -= s.accel * 0.6 * dmgK * Math.max(0, 1 - Math.pow(-v / rev, 2));
      }
    }
    a -= 0.12 * v + 0.001 * v * Math.abs(v);
    a -= 9.81 * grade;
    let nv = v + a * dt;
    if (brake > 0 && gas === 0 && v > 0.3 && nv < 0) nv = 0;
    nv = clamp(nv, -s.maxSpeed * 0.3, s.maxSpeed * 1.02);

    const tgt = clamp(ctrl.steer || 0, -1, 1) * s.maxSteer;
    this.steer += (tgt - this.steer) * Math.min(1, dt * (Math.abs(ctrl.steer || 0) > 0.05 ? 7 : 12));
    const sf = 1 / (1 + Math.pow(nv / 12, 2)); // less steering lock at speed
    this.theta = wrap(this.theta + ((nv * Math.tan(this.steer * sf)) / s.wheelbase) * dt);
    this.v = nv;
    const [gx, gz] = this.forward();
    this.x += gx * nv * dt;
    this.z += gz * nv * dt;

    const crash = this.resolve(statics, others);
    this.x = clamp(this.x, -LIMIT, LIMIT);
    this.z = clamp(this.z, -LIMIT, LIMIT);
    this.spin += (this.v * dt) / s.wheelR;
    this.place();
    for (const w of this.wheels) w.rotation.x = this.spin;
    return crash;
  }

  // Pushes the car out of obstacles, keeps the sliding part of its speed, and returns the impact speed on a new contact.
  resolve(statics, others) {
    const obs = others.length ? statics.concat(others.flatMap((o) => o.circles())) : statics;
    let impact = 0, contact = false;
    for (let iter = 0; iter < 2; iter++) {
      let moved = false;
      for (let k = 0; k < 2; k++) {
        for (const o of obs) {
          const hit = separate(this.circleAt(k), o);
          if (!hit) continue;
          this.x += hit.nx * hit.depth;
          this.z += hit.nz * hit.depth;
          moved = contact = true;
          const [fx, fz] = this.forward();
          const vx = fx * this.v, vz = fz * this.v;
          const vn = vx * hit.nx + vz * hit.nz;
          if (vn < 0) {
            impact = Math.max(impact, -vn);
            const sx = vx - hit.nx * vn, sz = vz - hit.nz * vn;
            this.v = sx * fx + sz * fz;
          }
        }
      }
      if (!moved) break;
    }
    if (!contact) { this.touching = false; return 0; }
    const newHit = !this.touching;
    this.touching = true;
    if (newHit && impact > 2.5) {
      this.damage = Math.min(100, this.damage + (impact - 2.5) * 2.2);
      this.refreshPaint();
      return impact;
    }
    return 0;
  }
}
