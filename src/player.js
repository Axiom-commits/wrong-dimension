import * as THREE from 'three';
import { heightAt, WORLD_SIZE } from './terrain.js';
import { CharacterAnimator } from './character.js';

const GRAVITY = -30;
const JUMP_SPEED = 9.5;
const WALK_SPEED = 4.2;
const RUN_SPEED = 7.8;
const ACCEL = 9;
const TURN_RATE = 12;
const BODY_RADIUS = 0.32;
const LIMIT = WORLD_SIZE / 2 - 8;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class Player {
  constructor(scene, model, colliders, plat = null) {
    this.root = model.root;
    this.colliders = colliders;
    this.plat = plat;
    this.vehicles = []; // live vehicle list, set by main.js
    this.anim = new CharacterAnimator(model.rig);
    this.vel = new THREE.Vector2(); // horizontal velocity (x, z)
    this.vy = 0;
    this.grounded = true;
    this.facing = 0;
    scene.add(this.root);
  }

  teleport(x, z, y = null) {
    x = clamp(x, -LIMIT, LIMIT);
    z = clamp(z, -LIMIT, LIMIT);
    this.root.position.set(x, y ?? heightAt(x, z), z);
    this.vy = 0;
    this.grounded = true;
    this.vel.set(0, 0);
  }

  setVisible(v) { this.root.visible = v; }

  // input.move: x = right, y = down (screen space), each -1..1. camYaw: camera yaw, so movement is camera-relative.
  update(dt, input, camYaw) {
    const m = input.move;
    const mag = Math.min(1, Math.hypot(m.x, m.y));
    const sprint = input.sprintHeld && mag > 0.2;

    let dx = 0, dz = 0;
    if (mag > 0.01) {
      const fwd = -m.y, rgt = m.x;
      const sy = Math.sin(camYaw), cy = Math.cos(camYaw);
      dx = -sy * fwd + cy * rgt;
      dz = -cy * fwd - sy * rgt;
      const L = Math.hypot(dx, dz) || 1;
      dx /= L; dz /= L;
    }
    const top = (sprint ? RUN_SPEED : WALK_SPEED) * mag;
    const k = Math.min(1, dt * ACCEL);
    this.vel.x += (dx * top - this.vel.x) * k;
    this.vel.y += (dz * top - this.vel.y) * k;

    const hs = Math.hypot(this.vel.x, this.vel.y);
    if (hs > 0.25) {
      this.facing = lerpAngle(this.facing, Math.atan2(this.vel.x, this.vel.y), 1 - Math.exp(-dt * TURN_RATE));
    }
    this.root.rotation.y = this.facing;

    const wasGrounded = this.grounded;
    if (input.consumeJump() && wasGrounded) {
      this.vy = JUMP_SPEED;
      this.grounded = false;
    }

    const p = this.root.position;
    const prevY = p.y;
    const lift = this.plat ? this.plat.liftTarget(p.x, p.z, p.y) : null;
    if (lift !== null) this.vy += (lift - this.vy) * Math.min(1, dt * 8);
    else this.vy += GRAVITY * dt;
    p.x += this.vel.x * dt;
    p.z += this.vel.y * dt;
    p.y += this.vy * dt;

    this.resolveColliders(p);
    p.x = clamp(p.x, -LIMIT, LIMIT);
    p.z = clamp(p.z, -LIMIT, LIMIT);

    // Use the higher of the last and current height, so a fast fall can't pass through an island top.
    const platTop = this.plat ? this.plat.groundAt(p.x, p.z, Math.max(p.y, prevY)) : -Infinity;
    const ground = Math.max(heightAt(p.x, p.z), platTop);

    if (p.y <= ground) {
      p.y = ground;
      if (this.vy < 0) this.vy = 0;
      this.grounded = true;
    } else if (wasGrounded && this.vy <= 0 && p.y - ground < 0.45) {
      // Stay attached to the ground when walking down slopes.
      p.y = ground;
      this.vy = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    this.anim.update(dt, hs / RUN_SPEED, this.grounded);
  }

  resolveColliders(p) {
    for (const c of this.colliders) {
      if (c.box) {
        // Axis-aligned building footprint: push out along the axis of least overlap.
        const dx = p.x - c.x, dz = p.z - c.z;
        const ox = c.hx + BODY_RADIUS - Math.abs(dx);
        const oz = c.hz + BODY_RADIUS - Math.abs(dz);
        if (ox > 0 && oz > 0) {
          if (ox < oz) p.x += dx >= 0 ? ox : -ox;
          else p.z += dz >= 0 ? oz : -oz;
        }
        continue;
      }
      this.pushCircle(p, c);
    }
    // Parked and driven vehicles block walking too.
    for (const v of this.vehicles) for (const c of v.circles()) this.pushCircle(p, c);
  }

  pushCircle(p, c) {
    const dx = p.x - c.x, dz = p.z - c.z;
    const r = c.r + BODY_RADIUS;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      const d = Math.sqrt(d2) || 0.0001;
      const push = r - d;
      p.x += (dx / d) * push;
      p.z += (dz / d) * push;
    }
  }
}
