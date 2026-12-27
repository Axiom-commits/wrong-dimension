import * as THREE from 'three';
import { smoothstep } from './noise.js';

const TOP_DAY = new THREE.Color(0.22, 0.46, 0.86);
const TOP_NIGHT = new THREE.Color(0.008, 0.012, 0.03);
const HOR_DAY = new THREE.Color(0.66, 0.79, 0.92);
const HOR_NIGHT = new THREE.Color(0.035, 0.045, 0.08);
const HOR_DUSK = new THREE.Color(1.0, 0.52, 0.28);
const SUN_DAY = new THREE.Color(1.0, 0.95, 0.86);
const SUN_DUSK = new THREE.Color(1.0, 0.5, 0.22);
const MOON = new THREE.Color(0.5, 0.6, 0.9);
const HEMI_DAY = new THREE.Color(0.7, 0.82, 1.0);
const HEMI_NIGHT = new THREE.Color(0.1, 0.13, 0.22);
const HEMI_GROUND = new THREE.Color(0.22, 0.2, 0.14);

const SKY_VS = `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FS = `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunStrength;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.5));
  col = mix(uGround, col, smoothstep(-0.12, 0.03, h));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 6.0) * 0.25 + pow(sd, 500.0) * 4.0 * uSunStrength);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

// Sky dome, fog, sun, and the day/night cycle. update() is called every frame.
export function createEnvironment(scene, q) {
  const uniforms = {
    uTop: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGround: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 1, 1) },
    uSunStrength: { value: 1 },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1000, 32, 16),
    new THREE.ShaderMaterial({ uniforms, side: THREE.BackSide, depthWrite: false, vertexShader: SKY_VS, fragmentShader: SKY_FS }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  scene.fog = new THREE.FogExp2(0x9fb4c8, q.fogDensity);

  const hemi = new THREE.HemisphereLight(HEMI_DAY, HEMI_GROUND, 0.8);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 2.5);
  sun.castShadow = q.shadows;
  if (q.shadows) {
    sun.shadow.mapSize.set(q.mapSize, q.mapSize);
    const c = sun.shadow.camera;
    c.left = -q.shadowDist; c.right = q.shadowDist; c.top = q.shadowDist; c.bottom = -q.shadowDist;
    c.near = 1; c.far = 400;
    c.updateProjectionMatrix();
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    if (q.shadowSoft) {
      // VSM: the blur radius sets how soft the edges are; blurSamples sets its quality.
      sun.shadow.radius = q.shadowSoft.radius;
      sun.shadow.blurSamples = q.shadowSoft.blur;
    }
  }
  scene.add(sun, sun.target);

  const sunDir = new THREE.Vector3();
  const sunCol = new THREE.Color(1, 1, 1);

  function update(hour, focus, camPos) {
    sky.position.copy(camPos);
    const el = ((hour - 6) / 12) * Math.PI; // 0 at 06:00, PI/2 at noon, PI at 18:00
    const sinE = Math.sin(el), cosE = Math.cos(el);
    const dayF = smoothstep(-0.12, 0.2, sinE);
    const duskF = 1 - smoothstep(0, 0.35, Math.abs(sinE));
    sunDir.set(cosE * 0.8, sinE, 0.35).normalize();

    uniforms.uSunDir.value.copy(sunDir);
    uniforms.uTop.value.lerpColors(TOP_NIGHT, TOP_DAY, dayF);
    uniforms.uHorizon.value.lerpColors(HOR_NIGHT, HOR_DAY, dayF).lerp(HOR_DUSK, duskF * 0.7);
    uniforms.uGround.value.copy(uniforms.uHorizon.value).multiplyScalar(0.35);
    uniforms.uSunColor.value.lerpColors(MOON, SUN_DAY, dayF).lerp(SUN_DUSK, duskF * 0.8);
    uniforms.uSunStrength.value = dayF;

    sun.color.copy(uniforms.uSunColor.value);
    sunCol.copy(uniforms.uSunColor.value).multiplyScalar(Math.max(0, sinE) * 3.0);
    sun.intensity = Math.max(0, sinE) * 3.0;
    hemi.color.lerpColors(HEMI_NIGHT, HEMI_DAY, dayF);
    hemi.intensity = 0.3 + dayF * 0.6;
    scene.fog.color.copy(uniforms.uHorizon.value);

    sun.position.copy(focus).addScaledVector(sunDir, 150);
    sun.target.position.copy(focus);
    sun.target.updateMatrixWorld();
    return dayF;
  }

  return { update, sun, sunDirection: () => sunDir, sunColour: () => sunCol };
}
