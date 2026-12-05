import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

/**
 * Unit oloid: convex hull of two perpendicular unit circles, each passing
 * through the other's centre. Coordinates and the rolling development follow
 * Dirnboeck and Stachel, Journal for Geometry and Graphics, 1997:
 *
 *   kA: x^2 + (y + 1/2)^2 = 1, z = 0
 *   kB: (y - 1/2)^2 + z^2 = 1, x = 0
 *
 * One rolling stroke is given in closed form. Later strokes are the same net
 * reflected across the end generator, which is how the second half of the
 * developable surface unrolls onto the plane.
 */

export const T_LIMIT = (2 * Math.PI) / 3;

export function isMobileView() {
  return window.matchMedia('(max-width: 720px), (pointer: coarse)').matches;
}

export function reducedMotionPreferred() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function circleA(t) {
  return new THREE.Vector3(Math.sin(t), -0.5 - Math.cos(t), 0);
}

function circleB(u) {
  return new THREE.Vector3(0, 0.5 + Math.cos(u), Math.sin(u));
}

export function generatorPoints(t, signZ = -1) {
  const c = Math.cos(t);
  const A = circleA(t);
  const denom = 1 + c;
  const By = 0.5 - c / denom;
  const Bz = (signZ * Math.sqrt(Math.max(0, 1 + 2 * c))) / denom;
  return { A, B: new THREE.Vector3(0, By, Bz), c };
}

export function tangentA(t) {
  return new THREE.Vector3(Math.cos(t), Math.sin(t), 0);
}

export function frameAt(t, signZ = -1) {
  const { A, B } = generatorPoints(t, signZ);
  const v = tangentA(t);
  const AB = new THREE.Vector3().subVectors(B, A);
  const n = new THREE.Vector3().crossVectors(v, AB);
  if (n.lengthSq() < 1e-14) n.set(0, 0, 1);
  else n.normalize();
  if (n.dot(A) > 0) n.negate();
  const w = new THREE.Vector3().crossVectors(n, v).normalize();
  return { A, B, v, w, n };
}

export function buildOloidGeometry(segments = 192) {
  const points = [];
  const n = Math.max(64, Math.floor(segments));
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    points.push(circleA(t), circleB(t));
  }
  const geometry = new ConvexGeometry(points);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function clampT(t) {
  const limit = T_LIMIT - 1e-5;
  return THREE.MathUtils.clamp(t, -limit, limit);
}

export function development(t) {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const one = 1 + c;
  const sinAlpha = (Math.sqrt(3) / 9) * s * (4 + 1 / one);
  const cosAlpha =
    (Math.sqrt(6) * Math.pow(Math.max(0, 1 + 2 * c), 1.5)) / (9 * Math.sqrt(one));
  const alpha = Math.atan2(sinAlpha, cosAlpha);
  const absIA =
    ((2 * Math.sqrt(3)) / 9) *
    (Math.sqrt(Math.max(0, 2 * (1 + 2 * c) * (1 - c))) +
      Math.acos(THREE.MathUtils.clamp((Math.sqrt(2) * c) / Math.sqrt(one), -1, 1)));
  const IA = (t < 0 ? -1 : t > 0 ? 1 : 0) * absIA;
  const IIA = (Math.sqrt(3) / 9) * (4 * (1 - c) + Math.log(2 / one));
  return { IA, IIA, alpha, sinAlpha, cosAlpha };
}

export function centreHeight(t) {
  const c = Math.cos(t);
  return (2 + c) / (2 * Math.sqrt(2 * (1 + c)));
}

const _iiiToYup = new THREE.Matrix4().set(
  1, 0, 0, 0,
  0, 0, 1, 0,
  0, 1, 0, 0,
  0, 0, 0, 1
);

/** Rigid motion for one stroke, body space to Three.js Y-up world. */
export function motionMatrix(t, signZ = -1) {
  const tt = clampT(t);
  const { A, v, w, n } = frameAt(tt, signZ);
  const { IA, IIA, alpha } = development(tt);
  const F = new THREE.Matrix4().makeBasis(v, w, n);
  const Finv = F.clone().transpose();
  const vW = new THREE.Vector3(Math.cos(alpha), Math.sin(alpha), 0);
  const wW = new THREE.Vector3(-Math.sin(alpha), Math.cos(alpha), 0);
  const nW = new THREE.Vector3(0, 0, 1);
  const W = new THREE.Matrix4().makeBasis(vW, wW, nW);
  const WF = new THREE.Matrix4().multiplyMatrices(W, Finv);
  const Aw = new THREE.Vector3(IA, IIA, 0);
  const trans = Aw.clone().sub(A.clone().applyMatrix4(WF));
  const Miii = WF.clone().setPosition(trans);
  return _iiiToYup.clone().multiply(Miii);
}

function worldGenerator(mat, t, signZ) {
  const { A, B } = frameAt(t, signZ);
  return {
    A: A.clone().applyMatrix4(mat),
    B: B.clone().applyMatrix4(mat),
  };
}

/** Planar isometry that maps segment P1Q1 to P2Q2, both in the XZ (ground) plane. */
function segmentMap(p1, q1, p2, q2) {
  const d1 = q1.clone().sub(p1);
  const d2 = q2.clone().sub(p2);
  d1.y = 0;
  d2.y = 0;
  const a1 = Math.atan2(d1.z, d1.x);
  const a2 = Math.atan2(d2.z, d2.x);
  const yaw = a2 - a1;
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const trans = p2.clone().sub(p1.clone().applyQuaternion(q));
  trans.y = 0;
  return new THREE.Matrix4().compose(trans, q, new THREE.Vector3(1, 1, 1));
}

/**
 * Build a long one-way roll: stroke 0 is the closed-form development, then each
 * following stroke is that same net reflected (via a planar isometry) across
 * the current end generator, with the other sign of B so the second half of
 * the surface comes into contact.
 */
export function buildRollPoses(stepsPerPhase = 180) {
  const tMin = clampT(-T_LIMIT);
  const tMax = clampT(T_LIMIT);
  const tsFwd = [];
  const tsBack = [];
  for (let i = 0; i < stepsPerPhase; i++) {
    const u = i / (stepsPerPhase - 1);
    tsFwd.push(tMin + (tMax - tMin) * u);
    tsBack.push(tMax + (tMin - tMax) * u);
  }

  const nPhases = 4;
  const poses = [];
  let align = new THREE.Matrix4();

  for (let phase = 0; phase < nPhases; phase++) {
    const signZ = phase % 2 === 0 ? -1 : 1;
    const ts = phase % 2 === 0 ? tsFwd : tsBack;
    const start = 0;

    if (phase > 0) {
      const prevSign = (phase - 1) % 2 === 0 ? -1 : 1;
      const prevT = (phase - 1) % 2 === 0 ? tMax : tMin;
      const prevPose = new THREE.Matrix4().multiplyMatrices(align, motionMatrix(prevT, prevSign));
      const nextBase = motionMatrix(ts[0], signZ);
      const prevG = worldGenerator(prevPose, prevT, prevSign);
      const nextG = worldGenerator(nextBase, ts[0], signZ);
      // Map the new stroke's starting generator onto the previous ending generator.
      align = segmentMap(nextG.A, nextG.B, prevG.A, prevG.B);
    }

    for (let i = start; i < ts.length; i++) {
      const base = motionMatrix(ts[i], signZ);
      poses.push(new THREE.Matrix4().multiplyMatrices(align, base));
    }
  }

  return { poses, tMin, tMax };
}

export function interpolatePose(poses, u) {
  const n = poses.length;
  const wrapped = ((u % 1) + 1) % 1;
  const x = wrapped * (n - 1);
  const i = Math.min(n - 2, Math.floor(x));
  const f = x - i;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const sa = new THREE.Vector3();
  const sb = new THREE.Vector3();
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  poses[i].decompose(a, qa, sa);
  poses[i + 1].decompose(b, qb, sb);
  a.lerp(b, f);
  qa.slerp(qb, f);
  const mat = new THREE.Matrix4().compose(a, qa, new THREE.Vector3(1, 1, 1));
  const origin = new THREE.Vector3().applyMatrix4(mat);
  a.x -= origin.x;
  a.z -= origin.z;
  return new THREE.Matrix4().compose(a, qa, new THREE.Vector3(1, 1, 1));
}

export const REST_POSE_U = 0.12;
