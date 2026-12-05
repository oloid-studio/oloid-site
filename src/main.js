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
const OVERLAY = document.querySelector('.overlay');
const FOOTER = document.querySelector('.footer');
YEAR_EL.textContent = String(new Date().getFullYear());
CONTACT_EL.href = `mailto:${CONTACT_EMAIL}`;
CONTACT_EL.textContent = CONTACT_EMAIL;

const BG = 0x0a0a0a;
const canvas = document.getElementById('stage');
const mobile = isMobileView();
const segments = mobile ? 128 : 192;

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: !mobile,
  alpha: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
renderer.setClearColor(BG, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.88;

const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);

const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
// Raised 3/4 view so the form stays readable and is not held edge-on.
camera.position.set(2.9, 3.2, 5.85);
camera.lookAt(0, 0.32, 0);
camera.updateMatrixWorld();

const key = new THREE.DirectionalLight(0xe8e8ea, 0.84);
key.position.set(2.6, 3.2, 3.4);
scene.add(key);

const fill = new THREE.DirectionalLight(0xc8c8cc, 0.16);
fill.position.set(-3.2, 1.4, 2.6);
scene.add(fill);

const rim = new THREE.DirectionalLight(0xe6eef4, 2.08);
rim.position.set(-0.4, 1.6, -4.4);
scene.add(rim);

const rimKick = new THREE.DirectionalLight(0xd2d8de, 0.55);
rimKick.position.set(2.8, 0.8, -3.2);
scene.add(rimKick);

const hemi = new THREE.HemisphereLight(0x3a3a40, 0x0a0a0a, 0.24);
scene.add(hemi);

const geometry = buildOloidGeometry(segments);
const material = new THREE.MeshStandardMaterial({
  color: 0x5a5b62,
  metalness: 0.12,
  roughness: 0.55,
  flatShading: false,
  envMapIntensity: 0.0,
});

material.onBeforeCompile = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `
    vec3 _viewDir = normalize(-vViewPosition);
    float _ndv = clamp(dot(normalize(normal), _viewDir), 0.0, 1.0);
    float _fres = pow(1.0 - _ndv, 2.4);
    outgoingLight += _fres * vec3(0.30, 0.32, 0.35);
    #include <opaque_fragment>
    `
  );
};

const mesh = new THREE.Mesh(geometry, material);
mesh.matrixAutoUpdate = false;

const holder = new THREE.Group();
holder.scale.setScalar(0.72);
holder.add(mesh);
scene.add(holder);

const steps = mobile ? 112 : 160;
const { poses } = buildRollPoses(steps);

const cycleSeconds = 9;
const SHAPE_TYPE_GAP = 88;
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
  mesh.matrix.copy(interpolatePose(poses, u));
  mesh.matrixWorldNeedsUpdate = true;
}

function projectMeshScreen() {
  mesh.updateWorldMatrix(true, true);
  const pos = mesh.geometry.getAttribute('position');
  const height = Math.max(1, window.innerHeight);
  const width = Math.max(1, window.innerWidth);
  const v = new THREE.Vector3();
  let top = Infinity;
  let bottom = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    mesh.localToWorld(v);
    v.project(camera);
    if (v.z < -1 || v.z > 1) continue;
    const sy = (-v.y * 0.5 + 0.5) * height;
    if (sy < top) top = sy;
    if (sy > bottom) bottom = sy;
  }
  if (!Number.isFinite(top) || !Number.isFinite(bottom)) {
    return { top: height * 0.28, bottom: height * 0.52, width, height };
  }
  return { top, bottom, width, height };
}

function worldYForPixels(pixels) {
  const target = new THREE.Vector3(0, 0.32, 0);
  const dist = camera.position.distanceTo(target);
  const worldHeight = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5) * dist;
  return (pixels / Math.max(1, window.innerHeight)) * worldHeight;
}

const LAYOUT_SAMPLES = [0, 0.08, 0.18, 0.32, 0.5, 0.68, 0.82, 0.95];

function projectUnion() {
  let top = Infinity;
  let bottom = -Infinity;
  let width = 1;
  let height = 1;
  for (const u of LAYOUT_SAMPLES) {
    applyPose(u);
    holder.updateMatrixWorld(true);
    const shape = projectMeshScreen();
    width = shape.width;
    height = shape.height;
    if (shape.top < top) top = shape.top;
    if (shape.bottom > bottom) bottom = shape.bottom;
  }
  return { top, bottom, width, height };
}

function layoutHero() {
  if (!OVERLAY) return;
  camera.updateMatrixWorld();
  const ref = poseLock != null ? poseLock : REST_POSE_U;
  holder.position.y = 0;
  holder.updateMatrixWorld(true);
  const footerH = FOOTER ? FOOTER.getBoundingClientRect().height : 48;
  const avail = Math.max(1, window.innerHeight - footerH);
  OVERLAY.style.bottom = 'auto';
  OVERLAY.style.transform = 'none';
  const typeH = OVERLAY.getBoundingClientRect().height;
  for (let i = 0; i < 4; i++) {
    const shape = projectUnion();
    const groupHeight = (shape.bottom - shape.top) + SHAPE_TYPE_GAP + typeH;
    const desiredTop = (avail - groupHeight) * 0.5;
    const deltaPx = shape.top - desiredTop;
    if (Math.abs(deltaPx) < 0.5) break;
    holder.position.y += worldYForPixels(deltaPx);
    holder.updateMatrixWorld(true);
  }
  const shape = projectUnion();
  OVERLAY.style.top = `${shape.bottom + SHAPE_TYPE_GAP}px`;
  applyPose(ref);
  holder.updateMatrixWorld(true);
}

function resize() {
  const width = Math.max(1, window.innerWidth);
  const height = Math.max(1, window.innerHeight);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileView() ? 1.5 : 2));
  renderer.setSize(width, height, false);
  layoutHero();
}

window.addEventListener('resize', () => {
  resize();
  renderer.render(scene, camera);
});

resize();
applyPose(poseLock != null ? poseLock : REST_POSE_U);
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
window.__oloidClearLock = () => {
  poseLock = null;
};
window.__oloidLayoutInfo = () => {
  const shape = projectMeshScreen();
  const overlayRect = OVERLAY.getBoundingClientRect();
  const footerH = FOOTER ? FOOTER.getBoundingClientRect().height : 0;
  return {
    shapeTop: shape.top,
    shapeBottom: shape.bottom,
    typeTop: overlayRect.top,
    typeBottom: overlayRect.bottom,
    gap: overlayRect.top - shape.bottom,
    groupTop: shape.top,
    groupBottom: overlayRect.bottom,
    groupCenter: (shape.top + overlayRect.bottom) * 0.5,
    frameCenter: (window.innerHeight - footerH) * 0.5,
    footerH,
    width: window.innerWidth,
    height: window.innerHeight,
  };
};
