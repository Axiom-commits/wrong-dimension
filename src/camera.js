import * as THREE from 'three';
import { heightAt } from './terrain.js';

const FOCUS_HEIGHT = 1.5;
const DIST = 3.6;
const SHOULDER = 0.55; // over-the-shoulder offset to the right
const DRIVE_DIST = 7.5;

const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

// Camera yaw is the direction from the focus point to the camera. Behind a car that is heading + PI.
export class ThirdPersonCamera {
  constructor(camera) {
    this.cam = camera;
    this.yaw = 0;
    this.pitch = 0.2;
    this.first = false;
    this.inited = false;
    this.idle = 99; // seconds since the player last dragged the view
    this.pos = new THREE.Vector3();
    this._d = new THREE.Vector3();
  }

  // Drag right / arrow right turns the view right.
  look(dx, dy, sens = 1) {
    this.yaw -= dx * 0.0045 * sens;
    this.pitch = Math.min(1.1, Math.max(-0.25, this.pitch - dy * 0.003 * sens));
    this.idle = 0;
  }

  toggleFirst() {
    this.first = !this.first;
    this.inited = false;
    this.cam.fov = this.first ? 72 : 60;
    this.cam.updateProjectionMatrix();
  }

  update(dt, p) {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);

    if (this.first) {
      const hx = p.x, hy = p.y + 1.62, hz = p.z;
      this.cam.position.set(hx, hy, hz);
      this.cam.lookAt(hx - sy * cp, hy - sp, hz - cy * cp);
      return;
    }

    const fx = p.x, fy = p.y + FOCUS_HEIGHT, fz = p.z;
    const rx = cy, rz = -sy;
    const dX = fx + sy * cp * DIST + rx * SHOULDER;
    const dY = fy + sp * DIST;
    const dZ = fz + cy * cp * DIST + rz * SHOULDER;
    const minY = heightAt(dX, dZ) + 0.6;
    this._d.set(dX, Math.max(dY, minY), dZ);
    if (!this.inited) { this.pos.copy(this._d); this.inited = true; }
    else this.pos.lerp(this._d, 1 - Math.exp(-dt * 16));
    this.cam.position.copy(this.pos);
    this.cam.lookAt(fx + rx * SHOULDER * 0.8, fy - 0.1, fz + rz * SHOULDER * 0.8);
  }

  // Chase camera for driving. Yaw eases behind the car unless the player is dragging the view.
  updateDrive(dt, car) {
    this.idle += dt;
    if (!this.first && this.idle > 1.6) {
      const d = wrap(car.theta + Math.PI - this.yaw);
      this.yaw += d * (1 - Math.exp(-dt * 2.2));
    }
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fx = Math.sin(car.theta), fz = Math.cos(car.theta);

    if (this.first) {
      const hx = car.x + fx * 0.2, hy = car.y + 1.15, hz = car.z + fz * 0.2;
      this.cam.position.set(hx, hy, hz);
      this.cam.lookAt(hx - sy * cp, hy - sp, hz - cy * cp);
      this.inited = false;
      return;
    }

    const fy = car.y + 1.5;
    const dX = car.x + sy * cp * DRIVE_DIST;
    const dY = fy + sp * DRIVE_DIST + 0.5;
    const dZ = car.z + cy * cp * DRIVE_DIST;
    const minY = heightAt(dX, dZ) + 0.6;
    this._d.set(dX, Math.max(dY, minY), dZ);
    if (!this.inited) { this.pos.copy(this._d); this.inited = true; }
    else this.pos.lerp(this._d, 1 - Math.exp(-dt * 8));
    this.cam.position.copy(this.pos);
    this.cam.lookAt(car.x + fx * 3, car.y + 1.0, car.z + fz * 3);
  }
}
