import * as THREE from 'three';

/**
 * Unit oloid: the convex hull of two perpendicular unit circles, each
 * passing through the other's centre. Coordinates and the rolling
 * development follow Dirnboeck and Stachel, Journal for Geometry and
 * Graphics, 1997:
 *
 *   kA: x^2 + (y + 1/2)^2 = 1, z = 0
 *   kB: (y - 1/2)^2 + z^2 = 1, x = 0
 *
 * The render mesh is the ruled developable surface itself, with analytic
 * supporting-plane normals (constant along each generator, varying
 * smoothly from one generator to the next). The two 240 degree circular
 * arcs are real creases and are not smoothed over.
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

function clampT(t) {
  return THREE.MathUtils.clamp(t, -T_LIMIT, T_LIMIT);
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
  if (n.lengthSq() < 1e-12) {
    // At the end generators B lies in the plane of kA; fall back to the circle plane.
    n.crossVectors(v, new THREE.Vector3(0, 0, 1));
    if (n.lengthSq() < 1e-12) n.set(0, 0, 1);
    else n.normalize();
  } else n.normalize();
  // n is inward (towards the origin).
  if (n.dot(A) > 0) n.negate();
  const w = new THREE.Vector3().crossVectors(n, v).normalize();
  return { A, B, v, w, n };
}

/**
 * Ruled oloid surface: at least 128 samples along each 240 degree arc,
 * generators tessellated between the two circles. Normals are the
 * outward supporting-plane normals, left sharp at the circular creases
 * by not sharing vertices between the two halves.
 */
export function buildOloidGeometry(segments = 192) {
  const tCount = Math.max(128, Math.floor(segments));
  const uCount = 20;
  const tMin = clampT(-T_LIMIT);
  const tMax = clampT(T_LIMIT);
  const positions = [];
  const normals = [];
  const indices = [];

  function addPatch(signZ) {
    const base = positions.length / 3;
    const first = positions.length;
    for (let i = 0; i < tCount; i++) {
      const t = tMin + (tMax - tMin) * (i / (tCount - 1));
      const { A, B, n } = frameAt(t, signZ);
      const nOut = n.clone().negate();
      for (let j = 0; j < uCount; j++) {
        const u = j / (uCount - 1);
        const P = A.clone().lerp(B, u);
        positions.push(P.x, P.y, P.z);
        normals.push(nOut.x, nOut.y, nOut.z);
      }
    }
    // Winding at mid-arc, where the generator is longest and not degenerate.
    const mid = Math.floor(tCount / 2);
    const { n: nMid } = frameAt(tMin + (tMax - tMin) * (mid / (tCount - 1)), signZ);
    const nOutMid = nMid.clone().negate();
    const midBase = first + mid * uCount * 3;
    const ax = positions[midBase];
    const ay = positions[midBase + 1];
    const az = positions[midBase + 2];
    const bx = positions[midBase + 3];
    const by = positions[midBase + 4];
    const bz = positions[midBase + 5];
    const cx = positions[midBase + uCount * 3];
    const cy = positions[midBase + uCount * 3 + 1];
    const cz = positions[midBase + uCount * 3 + 2];
    const e1x = bx - ax;
    const e1y = by - ay;
    const e1z = bz - az;
    const e2x = cx - ax;
    const e2y = cy - ay;
    const e2z = cz - az;
    const tx = e1y * e2z - e1z * e2y;
    const ty = e1z * e2x - e1x * e2z;
    const tz = e1x * e2y - e1y * e2x;
    const flip = tx * nOutMid.x + ty * nOutMid.y + tz * nOutMid.z < 0;

    for (let i = 0; i < tCount - 1; i++) {
      for (let j = 0; j < uCount - 1; j++) {
        const a = base + i * uCount + j;
        const b = a + 1;
        const c = a + uCount;
        const d = c + 1;
        if (flip) indices.push(a, c, b, b, c, d);
        else indices.push(a, b, c, b, d, c);
      }
    }
  }

  addPatch(-1);
  addPatch(1);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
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

function zFlip() {
  return new THREE.Matrix4().set(
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, -1, 0,
    0, 0, 0, 1
  );
}

/** Reflection through the vertical plane that contains the ground line AB. */
function reflectionAcrossLineXZ(a, b) {
  const d = new THREE.Vector3(b.x - a.x, 0, b.z - a.z);
  if (d.lengthSq() < 1e-14) d.set(1, 0, 0);
  else d.normalize();
  const dx = d.x;
  const dz = d.z;
  const R = new THREE.Matrix4().set(
    2 * dx * dx - 1, 0, 2 * dx * dz, 0,
    0, 1, 0, 0,
    2 * dz * dx, 0, 2 * dz * dz - 1, 0,
    0, 0, 0, 1
  );
  const pre = new THREE.Matrix4().makeTranslation(-a.x, 0, -a.z);
  const post = new THREE.Matrix4().makeTranslation(a.x, 0, a.z);
  return post.multiply(R).multiply(pre);
}

/**
 * Subtract the net travel along the rolling line so the mesh stays in
 * frame, but keep the sideways meander (the oloid's characteristic wobble)
 * and the small height variation.
 */
function centerPosesKeepingWobble(poses) {
  const origins = poses.map((m) => new THREE.Vector3().applyMatrix4(m));
  const n = origins.length;
  const travel = origins[n - 1].clone().sub(origins[0]);
  travel.y = 0;
  const dir = travel.lengthSq() < 1e-10 ? new THREE.Vector3(1, 0, 0) : travel.normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);

  const along = origins.map((o) => o.x * dir.x + o.z * dir.z);
  const lat = origins.map((o) => o.x * side.x + o.z * side.z);
  const alongAdj = along.map((a, i) => a - (along[0] + (along[n - 1] - along[0]) * (i / (n - 1))));
  const meanA = alongAdj.reduce((s, v) => s + v, 0) / n;
  const meanL = lat.reduce((s, v) => s + v, 0) / n;

  const T = new THREE.Vector3();
  const Q = new THREE.Quaternion();
  const S = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const da = alongAdj[i] - meanA;
    const dl = lat[i] - meanL;
    const nx = dir.x * da + side.x * dl;
    const nz = dir.z * da + side.z * dl;
    poses[i].decompose(T, Q, S);
    T.x += nx - origins[i].x;
    T.z += nz - origins[i].z;
    poses[i].compose(T, Q, S);
  }
}

/**
 * One-way developable roll. Each stroke after the first is the previous net
 * reflected across the end generator, so the surface unrolls along a straight
 * line instead of retracing.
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
  const F = zFlip();
  let worldR = new THREE.Matrix4();
  let bodyF = new THREE.Matrix4();

  for (let phase = 0; phase < nPhases; phase++) {
    const ts = phase % 2 === 0 ? tsFwd : tsBack;
    const start = 0;
    for (let i = start; i < ts.length; i++) {
      const M = motionMatrix(ts[i], -1);
      const MF = new THREE.Matrix4().multiplyMatrices(M, bodyF);
      poses.push(new THREE.Matrix4().multiplyMatrices(worldR, MF));
    }
    const endT = phase % 2 === 0 ? tMax : tMin;
    const endPose = poses[poses.length - 1];
    const endG = worldGenerator(endPose, endT, -1);
    const endA = endG.A.clone();
    const endB = endG.B.clone();
    // After an odd phase, body space is flipped, so the end generator in
    // body coordinates is the z-image of the signZ=-1 generator.
    if (phase % 2 === 1) {
      const flipped = frameAt(endT, -1);
      flipped.A.z *= -1;
      flipped.B.z *= -1;
      endA.copy(flipped.A).applyMatrix4(endPose);
      endB.copy(flipped.B).applyMatrix4(endPose);
    }
    const R = reflectionAcrossLineXZ(endA, endB);
    worldR = new THREE.Matrix4().multiplyMatrices(R, worldR);
    bodyF = phase % 2 === 0 ? F.clone() : new THREE.Matrix4();
  }

  centerPosesKeepingWobble(poses);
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
  return new THREE.Matrix4().compose(a, qa, new THREE.Vector3(1, 1, 1));
}

export const REST_POSE_U = 0.32;
