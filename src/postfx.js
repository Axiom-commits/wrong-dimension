import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SavePass } from 'three/examples/jsm/postprocessing/SavePass.js';

// Post-processing chain: scene -> [AO] -> [motion blur] -> bloom -> tone map + output.
// Each optional effect is only created for presets that enable it, so Low stays on the cheap path.

// Motion blur: blends the frame with a velocity-based reprojection (camera motion).
const MotionBlurShader = {
  uniforms: {
    tDiffuse: { value: null },
    tPrev: { value: null },
    strength: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D tPrev; uniform float strength; varying vec2 vUv;
    void main(){
      vec4 cur = texture2D(tDiffuse, vUv);
      vec4 prev = texture2D(tPrev, vUv);
      gl_FragColor = mix(cur, prev, strength);
    }`,
};

// Volumetric fog: marches a ray through a height-fading fog layer, lit by the sun. Depth comes from the GTAO pass or a depth target.
const VolFogShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    density: { value: 0 },
    sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunColor: { value: new THREE.Color(1, 1, 1) },
    fogColor: { value: new THREE.Color(0.7, 0.8, 0.9) },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 1600 },
    invProj: { value: new THREE.Matrix4() },
    camWorld: { value: new THREE.Matrix4() },
    camPos: { value: new THREE.Vector3() },
    fogTop: { value: 30 },
    time: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform float density; uniform vec3 sunDir; uniform vec3 sunColor; uniform vec3 fogColor;
    uniform float cameraNear; uniform float cameraFar;
    uniform mat4 invProj; uniform mat4 camWorld; uniform vec3 camPos; uniform float fogTop; uniform float time;
    varying vec2 vUv;
    float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
    float heightFog(vec3 p){ return exp(-max(p.y, 0.0) * 0.08) * (0.6 + 0.4 * sin(p.x*0.03 + time*0.2) * sin(p.z*0.027 - time*0.15)); }
    void main(){
      vec4 scene = texture2D(tDiffuse, vUv);
      float d = texture2D(tDepth, vUv).x;
      vec4 ndc = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec4 vp = invProj * ndc; vp /= vp.w;
      vec3 wp = (camWorld * vec4(vp.xyz, 1.0)).xyz;
      vec3 ro = camPos; vec3 rd = wp - ro;
      float dist = min(length(rd), 400.0);
      rd = normalize(rd);
      float steps = 24.0;
      float dt = dist / steps;
      float jitter = hash(vec3(vUv * 900.0, time));
      float acc = 0.0; vec3 scat = vec3(0.0);
      float phase = pow(max(dot(rd, sunDir), 0.0), 6.0) * 0.8 + 0.2;
      for (float i = 0.0; i < 24.0; i++) {
        float t = (i + jitter) * dt;
        vec3 p = ro + rd * t;
        float dens = density * heightFog(p) * step(0.0, fogTop - p.y + 500.0);
        acc += dens * dt;
        scat += dens * dt * sunColor * phase;
      }
      float T = exp(-acc);
      vec3 col = scene.rgb * T + fogColor * (1.0 - T) + scat * 0.6;
      gl_FragColor = vec4(col, scene.a);
    }`,
};

export function createPostFX(renderer, scene, camera, q) {
  const size = renderer.getSize(new THREE.Vector2());
  const pr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, {
    type: THREE.HalfFloatType,
    samples: q.antialias ? 4 : 0,
    depthTexture: new THREE.DepthTexture(size.x * pr, size.y * pr),
  });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr);
  composer.setSize(size.x, size.y);
  composer.addPass(new RenderPass(scene, camera));

  let gtao = null;
  if (q.ao) {
    gtao = new GTAOPass(scene, camera, size.x, size.y);
    gtao.output = GTAOPass.OUTPUT.Default;
    gtao.blendIntensity = q.ao.intensity;
    gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1, thickness: 1, scale: 1, samples: q.ao.samples, distanceFallOff: 1 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    composer.addPass(gtao);
  }

  let fog = null;
  if (q.volFog) {
    fog = new ShaderPass(VolFogShader);
    fog.material.uniforms.tDepth.value = rt.depthTexture;
    fog.material.uniforms.cameraNear.value = camera.near;
    fog.material.uniforms.cameraFar.value = camera.far;
    composer.addPass(fog);
  }

  let motion = null;
  let history = null;
  if (q.motionBlur) {
    // History: SavePass copies the frame before blur into its own target, which the next frame reads.
    history = new SavePass(new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType }));
    motion = new ShaderPass(MotionBlurShader);
    // Order matters: blend with the saved previous frame first, then save this frame for the next one.
    composer.addPass(motion);
    composer.addPass(history);
  }

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), q.bloom.strength, q.bloom.radius, q.bloom.threshold);
  composer.addPass(bloom);
  // Output pass applies ACES tone mapping and the sRGB transfer function.
  composer.addPass(new OutputPass());

  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = q.exposure;

  function setSize(w, h) {
    composer.setSize(w, h);
    if (gtao) gtao.setSize(w, h);
    if (history) history.renderTarget.setSize(w * pr, h * pr);
  }

  let prevValid = false;
  const prevMatrix = new THREE.Matrix4();
  const curMatrix = new THREE.Matrix4();

  function render(dt, t, sunDir, sunColor, dayF, camPosVec) {
    if (fog) {
      const u = fog.material.uniforms;
      u.density.value = q.volFog.density * (0.4 + 0.6 * dayF);
      u.sunDir.value.copy(sunDir);
      u.sunColor.value.copy(sunColor);
      u.fogColor.value.setRGB(0.55 + 0.25 * dayF, 0.62 + 0.2 * dayF, 0.7 + 0.2 * dayF);
      u.invProj.value.copy(camera.projectionMatrixInverse);
      u.camWorld.value.copy(camera.matrixWorld);
      u.camPos.value.copy(camPosVec);
      u.time.value = t;
    }
    if (motion) {
      // Blur strength grows with camera motion; prev frame is read from the last composed output.
      curMatrix.copy(camera.matrixWorld);
      const delta = prevValid ? curMatrix.elements.reduce((s, v, i) => s + Math.abs(v - prevMatrix.elements[i]), 0) : 0;
      motion.material.uniforms.strength.value = Math.min(0.35, delta * 0.25 * q.motionBlur);
      motion.material.uniforms.tPrev.value = history.renderTarget.texture;
      prevMatrix.copy(curMatrix);
      prevValid = true;
    }
    composer.render(dt);
  }

  return {
    render, setSize, bloom,
    ao: gtao,
    fog,
    motion,
    get passCount() { return composer.passes.length; },
  };
}

// Planar reflection for flat wet surfaces (city plaza). Uses three's Reflector, which renders the scene mirrored once per frame.
export function createWetReflector(Reflector, geometry, color, size) {
  const r = new Reflector(geometry, { color, textureWidth: size, textureHeight: size, clipBias: 0.003, multisample: 4 });
  return r;
}
