import * as THREE from 'three';
import { CONTACT_EMAIL } from './config.js';
import {
  buildOloidGeometry,
  buildRollPoses,
  interpolatePose,
  isMobileView,
  reducedMotionPreferred,
  REST_POSE_U,
} from './oloid.js';

const YEAR_EL = document.getElementById('year');
const CONTACT_EL = document.getElementById('contact');
YEAR_EL.textContent = String(new Date().getFullYear());
CONTACT_EL.href = `mailto:${CONTACT_EMAIL}`;
CONTACT_EL.textContent = CONTACT_EMAIL;

const canvas = document.getElementById('stage');
const mobile = isMobileView();
const segments = mobile ? 128 : 256;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !mobile,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
renderer.setClearColor(0x080809, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x080809);

const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
camera.position.set(1.55, 1.15, 7.35);
camera.lookAt(0, 0.32, 0);

const fill = new THREE.DirectionalLight(0xb7c0cc, 0.18);
fill.position.set(-2.4, 1.6, 3.2);
scene.add(fill);

const key = new THREE.DirectionalLight(0xf3f1ea, 0.22);
key.position.set(1.8, 2.4, 2.2);
scene.add(key);

const rim = new THREE.DirectionalLight(0xf7f5f0, 2.6);
rim.position.set(-0.6, 1.1, -3.6);
scene.add(rim);

const rimKick = new THREE.DirectionalLight(0xd5dde8, 0.85);
rimKick.position.set(2.4, 0.3, -2.2);
scene.add(rimKick);

const hemi = new THREE.HemisphereLight(0x2c3038, 0x080809, 0.55);
scene.add(hemi);

const geometry = buildOloidGeometry(segments);
const material = new THREE.MeshPhysicalMaterial({
  color: 0x5c5d64,
  metalness: 0.62,
  roughness: 0.38,
  clearcoat: 0.55,
  clearcoatRoughness: 0.28,
  reflectivity: 0.55,
  iridescence: 0,
  envMapIntensity: 0.0,
});

material.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `
    vec3 _viewDir = normalize(-vViewPosition);
    float _fres = pow(1.0 - clamp(dot(normalize(normal), _viewDir), 0.0, 1.0), 2.6);
    outgoingLight += _fres * vec3(0.28, 0.30, 0.33);
    #include <opaque_fragment>
    `
  );
};

const mesh = new THREE.Mesh(geometry, material);
mesh.matrixAutoUpdate = false;
const rimShell = new THREE.Mesh(
  geometry,
  new THREE.ShaderMaterial({
    vertexShader: `
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.8);
        f *= 0.45;
        gl_FragColor = vec4(vec3(0.78, 0.80, 0.84) * f, f);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
);
rimShell.matrixAutoUpdate = false;

const holder = new THREE.Group();
holder.scale.setScalar(0.72);
holder.position.y = -0.08;
holder.add(mesh);
holder.add(rimShell);
scene.add(holder);

const steps = mobile ? 112 : 160;
const { poses } = buildRollPoses(steps);

const cycleSeconds = 18;
let reduceMotion = reducedMotionPreferred();
let poseLock = null;
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const onMotionChange = (event) => {
  reduceMotion = event.matches;
};
if (motionQuery.addEventListener) motionQuery.addEventListener('change', onMotionChange);
else motionQuery.addListener(onMotionChange);

const stats = {
  frames: 0,
  startedAt: 0,
  lastFrameAt: 0,
  maxDt: 0,
  sumDt: 0,
};
window.__oloidStats = stats;

function applyPose(u) {
  const m = interpolatePose(poses, u);
  mesh.matrix.copy(m);
  mesh.matrixWorldNeedsUpdate = true;
  rimShell.matrix.copy(m);
  rimShell.matrixWorldNeedsUpdate = true;
}

function resize() {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileView() ? 1.5 : 2));
  renderer.setSize(width, height, false);
}

window.addEventListener('resize', () => {
  resize();
  if (reduceMotion) renderer.render(scene, camera);
});

resize();
applyPose(REST_POSE_U);
renderer.render(scene, camera);

let start = performance.now();
stats.startedAt = start;
stats.lastFrameAt = start;

function frame(now) {
  const dt = now - stats.lastFrameAt;
  if (stats.frames > 0) {
    stats.maxDt = Math.max(stats.maxDt, dt);
    stats.sumDt += dt;
  }
  stats.frames += 1;
  stats.lastFrameAt = now;

  if (poseLock != null) {
    applyPose(poseLock);
  } else if (!reduceMotion) {
    const u = ((now - start) / 1000 / cycleSeconds) % 1;
    applyPose(u);
  } else {
    applyPose(REST_POSE_U);
  }

  renderer.render(scene, camera);
  requestAnimationFrame(frame);

window.__oloidSetU = (u) => {
  poseLock = u;
  applyPose(u);
  renderer.render(scene, camera);
};
window.__oloidReduce = (on) => {
  reduceMotion = !!on;
  poseLock = on ? REST_POSE_U : null;
  if (on) applyPose(REST_POSE_U);
  renderer.render(scene, camera);
};
window.__oloidClearLock = () => { poseLock = null; };
}

requestAnimationFrame(frame);

window.__oloidSetU = (u) => {
  poseLock = u;
  applyPose(u);
  renderer.render(scene, camera);
};
window.__oloidReduce = (on) => {
  reduceMotion = !!on;
  poseLock = on ? REST_POSE_U : null;
  if (on) applyPose(REST_POSE_U);
  renderer.render(scene, camera);
};
window.__oloidClearLock = () => { poseLock = null; };
