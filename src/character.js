import * as THREE from 'three';

// Original character. Built from primitives on a joint hierarchy so it can be animated procedurally.
// Front of the character faces +Z. Feet sit at y = 0.
export const DEFAULT_APPEARANCE = {
  gender: 'male', hairStyle: 'short',
  skin: '#c08a62', hair: '#2a1b12',
  jacket: '#34523f', pants: '#2c2f36', shoes: '#1d1c1b',
};

export function createCharacter(options = {}) {
  const a = { ...DEFAULT_APPEARANCE, ...options };
  const female = a.gender === 'female';
  const std = (color, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness });
  const M = {
    skin: std(a.skin, 0.55), hair: std(a.hair, 0.6), jacket: std(a.jacket, 0.85),
    pants: std(a.pants, 0.9), shoes: std(a.shoes, 0.5), eye: std('#15151a', 0.3),
  };
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.95;
  root.add(hips);
  add(hips, new THREE.CapsuleGeometry(female ? 0.13 : 0.14, 0.1, 4, 12), M.pants, 0, 0.02, 0);

  const torso = new THREE.Group();
  hips.add(torso);
  const chest = add(torso, new THREE.CapsuleGeometry(0.15, 0.3, 6, 14), M.jacket, 0, 0.3, 0);
  chest.scale.set(female ? 1.0 : 1.2, 1, female ? 0.82 : 0.85);
  add(torso, new THREE.CylinderGeometry(0.05, 0.055, 0.1, 10), M.skin, 0, 0.645, 0);

  const head = new THREE.Group();
  head.position.y = 0.78;
  torso.add(head);
  const skull = add(head, new THREE.SphereGeometry(0.115, 20, 16), M.skin);
  skull.scale.set(0.95, 1.08, 1);
  add(head, new THREE.SphereGeometry(0.017, 8, 6), M.eye, -0.04, 0.0, 0.1);
  add(head, new THREE.SphereGeometry(0.017, 8, 6), M.eye, 0.04, 0.0, 0.1);

  // Hair styles
  if (a.hairStyle === 'long' || female) {
    add(head, new THREE.CapsuleGeometry(0.105, 0.3, 4, 10), M.hair, 0, -0.14, -0.06);
  }
  add(head, new THREE.SphereGeometry(0.122, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), M.hair, 0, 0.02, -0.01);
  if (a.hairStyle === 'bun') add(head, new THREE.SphereGeometry(0.05, 10, 8), M.hair, 0, 0.14, -0.1);

  const shoulderX = female ? 0.18 : 0.21;

  const makeArm = (side) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * shoulderX, 0.5, 0);
    torso.add(shoulder);
    add(shoulder, new THREE.CapsuleGeometry(0.045, 0.2, 4, 10), M.jacket, 0, -0.145, 0);
    const elbow = new THREE.Group();
    elbow.position.y = -0.29;
    shoulder.add(elbow);
    add(elbow, new THREE.CapsuleGeometry(0.04, 0.2, 4, 10), M.jacket, 0, -0.14, 0);
    add(elbow, new THREE.SphereGeometry(0.05, 10, 8), M.skin, 0, -0.3, 0);
    return { shoulder, elbow };
  };

  const makeLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.09, 0, 0);
    hips.add(hip);
    add(hip, new THREE.CapsuleGeometry(0.08, 0.28, 4, 10), M.pants, 0, -0.22, 0);
    const knee = new THREE.Group();
    knee.position.y = -0.44;
    hip.add(knee);
    add(knee, new THREE.CapsuleGeometry(0.065, 0.28, 4, 10), M.pants, 0, -0.22, 0);
    add(knee, new THREE.BoxGeometry(0.12, 0.08, 0.26), M.shoes, 0, -0.47, 0.05);
    return { hip, knee };
  };

  const legL = makeLeg(-1), legR = makeLeg(1);
  const armL = makeArm(-1), armR = makeArm(1);

  const rig = { hips, torso, head, legL, legR, armL, armR };
  return { root, rig };
}

// Procedural locomotion: walk/run cycle from speed, lean, arm swing, and a jump/fall pose when airborne.
export class CharacterAnimator {
  constructor(rig) {
    this.rig = rig;
    this.phase = 0;
    this.speed = 0;
    this.air = 0;
    this.time = 0;
  }

  update(dt, speed01, grounded) {
    const r = this.rig;
    this.time += dt;
    const target = Math.min(1, Math.max(0, speed01));
    this.speed += (target - this.speed) * Math.min(1, dt * 10);
    this.air += ((grounded ? 0 : 1) - this.air) * Math.min(1, dt * 12);
    const s = this.speed, a = this.air;
    this.phase += dt * (4.2 + s * 6.5);
    const p = this.phase;

    const amp = 0.12 + 0.5 * s;
    const swingL = Math.sin(p) * amp;
    const swingR = Math.sin(p + Math.PI) * amp;
    // Knee flexes while each leg swings forward.
    const kneeL = 0.06 + 0.7 * s * Math.pow(Math.max(0, Math.sin(p)), 2);
    const kneeR = 0.06 + 0.7 * s * Math.pow(Math.max(0, -Math.sin(p)), 2);
    const idle = Math.sin(this.time * 1.6) * 0.03 * (1 - s);

    // Positive rotation.x swings a limb backward; negative swings it forward.
    r.legL.hip.rotation.x = -swingL * (1 - a) + -0.55 * a;
    r.legR.hip.rotation.x = -swingR * (1 - a) + -0.35 * a;
    r.legL.knee.rotation.x = kneeL * (1 - a) + 1.1 * a;
    r.legR.knee.rotation.x = kneeR * (1 - a) + 0.9 * a;

    r.armL.shoulder.rotation.x = swingL * 0.7 * (1 - a) - 1.3 * a + idle;
    r.armR.shoulder.rotation.x = swingR * 0.7 * (1 - a) - 1.3 * a - idle;
    r.armL.shoulder.rotation.z = 0.08;
    r.armR.shoulder.rotation.z = -0.08;
    const bend = -(0.3 + 0.6 * s) * (1 - a) - 0.3 * a;
    r.armL.elbow.rotation.x = bend;
    r.armR.elbow.rotation.x = bend;

    r.torso.rotation.x = 0.03 + 0.07 * s * (1 - a);
    r.hips.position.y = 0.95 + Math.abs(Math.sin(p)) * 0.03 * s - a * 0.02;
  }

  setVisible(v) { this.rig.hips.parent.visible = v; }
}
