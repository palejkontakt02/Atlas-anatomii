// Deformacja w ruchu (z próby spike/realism/deform): skórowanie dual quaternion na nogach
// (bez zapadania pośladka i kolana) i zgrubienie brzuśca pracującego mięśnia.
import * as THREE from 'three';
import { SEGMENTS } from './rig.js';

const IDX = Object.fromEntries(SEGMENTS.map((s, i) => [s, i]));

/** Principal axes of a point set (power iteration on covariance). */
function pca(vs) {
  const c = vs.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(vs.length);
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const v of vs) {
    const d = [v.x - c.x, v.y - c.y, v.z - c.z];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j] / vs.length;
  }
  const mul = (M, x) => new THREE.Vector3(M[0][0] * x.x + M[0][1] * x.y + M[0][2] * x.z, M[1][0] * x.x + M[1][1] * x.y + M[1][2] * x.z, M[2][0] * x.x + M[2][1] * x.y + M[2][2] * x.z);
  const power = (M, x0) => { let x = x0.clone().normalize(); for (let i = 0; i < 60; i++) x = mul(M, x).normalize(); return x; };
  const e1 = power(C, new THREE.Vector3(0.3, 1, 0.2));
  const l1 = mul(C, e1).dot(e1);
  const C2 = C.map((r, i) => r.map((x, j) => x - l1 * e1.getComponent(i) * e1.getComponent(j)));
  let e2 = power(C2, new THREE.Vector3(1, 0.1, 0.4));
  e2.sub(e1.clone().multiplyScalar(e2.dot(e1))).normalize();
  const e3 = new THREE.Vector3().crossVectors(e1, e2).normalize();
  const sd = (e) => Math.sqrt(vs.reduce((a, v) => a + (v.clone().sub(c).dot(e)) ** 2, 0) / vs.length);
  return { c, e1, e2, e3, s3: sd(e3) };
}

/**
 * "Belly weight" per vertex, in object units: 0 at both ends of the muscle's long axis, max mid-belly,
 * tapered towards the side edges of flat muscles, scaled by the muscle's thickness (3rd PCA std dev).
 */
export function bellyAttribute(geom, vs, worldToObject, MAXT = 0.012) {
  const { c, e1, e2, s3 } = pca(vs);
  const proj = (e) => vs.map((v) => v.clone().sub(c).dot(e));
  const range = (a) => { const s = [...a].sort((x, y) => x - y); return [s[Math.floor(s.length * 0.01)], s[Math.floor(s.length * 0.99)]]; };
  const u1 = proj(e1), u2 = proj(e2), [a1, b1] = range(u1), [a2, b2] = range(u2);
  const out = new Float32Array(vs.length);
  const thick = Math.min(s3, MAXT); // płaskie/zakrzywione mięśnie: PCA zawyża grubość
  // kierunek zgrubienia: normalna uśredniona po zespawanych wierzchołkach (bez pęknięć na szwach normalnych)
  const nrm = geom.attributes.normal, dir = new Float32Array(vs.length * 3);
  const acc = new Map(), key = (v) => `${Math.round(v.x * 2e4)},${Math.round(v.y * 2e4)},${Math.round(v.z * 2e4)}`;
  const nv = new THREE.Vector3();
  vs.forEach((v, i) => { const k = key(v); const a = acc.get(k) || new THREE.Vector3(); a.add(nv.fromBufferAttribute(nrm, i)); acc.set(k, a); });
  vs.forEach((v, i) => { const a = acc.get(key(v)).clone().normalize(); dir[i * 3] = a.x; dir[i * 3 + 1] = a.y; dir[i * 3 + 2] = a.z; });
  for (let i = 0; i < vs.length; i++) {
    const t1 = THREE.MathUtils.clamp((u1[i] - a1) / (b1 - a1), 0, 1);
    const t2 = THREE.MathUtils.clamp((u2[i] - a2) / (b2 - a2), 0, 1);
    const along = Math.sin(Math.PI * t1) ** 1.6; // zero at the attachments
    const across = Math.sin(Math.PI * t2) ** 0.5;
    out[i] = along * across * thick * worldToObject;
  }
  return { belly: out, dir };
}

const DQS_PARS = /* glsl */`
attribute float aBelly;
attribute vec3 aBulgeDir;
attribute float aDqs; // 1 = DQS (stawy nóg), 0 = zwykłe LBS (bark/tułów: DQS tam „puchnie”)
uniform float uBulge;
vec4 dqQuatMul(vec4 a, vec4 b) { return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
vec4 dqMat2Quat(mat3 m) {
  float tr = m[0][0] + m[1][1] + m[2][2];
  if (tr > 0.0) { float s = sqrt(tr + 1.0) * 2.0; return vec4((m[1][2] - m[2][1]) / s, (m[2][0] - m[0][2]) / s, (m[0][1] - m[1][0]) / s, 0.25 * s); }
  if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { float s = sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]) * 2.0; return vec4(0.25 * s, (m[1][0] + m[0][1]) / s, (m[2][0] + m[0][2]) / s, (m[1][2] - m[2][1]) / s); }
  if (m[1][1] > m[2][2]) { float s = sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]) * 2.0; return vec4((m[1][0] + m[0][1]) / s, 0.25 * s, (m[2][1] + m[1][2]) / s, (m[2][0] - m[0][2]) / s); }
  float s = sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]) * 2.0; return vec4((m[2][0] + m[0][2]) / s, (m[2][1] + m[1][2]) / s, 0.25 * s, (m[0][1] - m[1][0]) / s);
}
void dqAdd(mat4 M, float w, vec4 ref, inout vec4 b0, inout vec4 be) {
  vec4 q = dqMat2Quat(mat3(M));
  vec4 e = 0.5 * dqQuatMul(vec4(M[3].xyz, 0.0), q);
  float sg = dot(q, ref) < 0.0 ? -1.0 : 1.0;
  b0 += w * sg * q; be += w * sg * e;
}
`;
const DQS_BASE = /* glsl */`
#include <skinbase_vertex>
vec4 dqR = dqMat2Quat(mat3(boneMatX));
vec4 dqB0 = vec4(0.0), dqBE = vec4(0.0);
dqAdd(boneMatX, skinWeight.x, dqR, dqB0, dqBE);
dqAdd(boneMatY, skinWeight.y, dqR, dqB0, dqBE);
dqAdd(boneMatZ, skinWeight.z, dqR, dqB0, dqBE);
dqAdd(boneMatW, skinWeight.w, dqR, dqB0, dqBE);
float dqN = length(dqB0); dqB0 /= dqN; dqBE /= dqN;
`;
const DQS_NORMAL = /* glsl */`
mat4 lbsM = bindMatrixInverse * (skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW) * bindMatrix;
{
  vec3 nb = mat3(bindMatrix) * objectNormal;
  nb = nb + 2.0 * cross(dqB0.xyz, cross(dqB0.xyz, nb) + dqB0.w * nb);
  objectNormal = mix(mat3(lbsM) * objectNormal, mat3(bindMatrixInverse) * nb, aDqs);
}
`;
const DQS_VERTEX = /* glsl */`
{
  vec3 p = (bindMatrix * vec4(transformed, 1.0)).xyz;
  p = p + 2.0 * cross(dqB0.xyz, cross(dqB0.xyz, p) + dqB0.w * p);
  p += 2.0 * (dqB0.w * dqBE.xyz - dqBE.w * dqB0.xyz + cross(dqB0.xyz, dqBE.xyz));
  transformed = mix((lbsM * vec4(transformed, 1.0)).xyz, (bindMatrixInverse * vec4(p, 1.0)).xyz, aDqs);
}
`;
const BULGE_DQS = /* glsl */`
{ // po skórowaniu: wzdłuż skórowanego, wygładzonego kierunku normalnej
  transformed += normalize(mat3(lbsM) * aBulgeDir + 1e-6) * uBulge * aBelly;
}
`;

/**
 * Łatka materiału skórowanej siatki: DQS tam, gdzie aDqs = 1 (nogi), zgrubienie brzuśca
 * o material.userData.uBulge.value (ułamek grubości mięśnia). Dokłada się do istniejącego
 * onBeforeCompile (materiał tkanki) i jego klucza programu.
 */
export function patchDeform(mat) {
  mat.userData.uBulge = mat.userData.uBulge || { value: 0 };
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, renderer) => {
    if (prev) prev.call(mat, sh, renderer);
    sh.uniforms.uBulge = mat.userData.uBulge;
    sh.vertexShader = sh.vertexShader
      .replace('#include <skinning_pars_vertex>', '#include <skinning_pars_vertex>\n' + DQS_PARS)
      .replace('#include <skinbase_vertex>', DQS_BASE)
      .replace('#include <skinnormal_vertex>', DQS_NORMAL)
      .replace('#include <skinning_vertex>', DQS_VERTEX + BULGE_DQS);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|deform`;
  return mat;
}

/** Zgrubienie przy danej aktywności: 0 dla szacunków (mvic = null), do BULGE_MAX przy 70% MVIC. */
export const BULGE_MAX = 0.32;
export function bulgeFor(mvic) {
  if (mvic === null || mvic === undefined) return 0;
  return BULGE_MAX * Math.sqrt(Math.min(Math.max(mvic, 0), 70) / 70);
}

/** Mięśnie, które grubieją (duże brzuśce uda i pośladka; płaskie mięśnie tułowia rozdymały się). */
export const BULGE_RE = /^(vastus_|rectus_femoris|gluteus_maximus|gluteus_medius)/;

const LEG = new Set(['pelvis', 'thighl', 'shankl', 'footl', 'thighr', 'shankr', 'footr'].map((k) => IDX[k]));
// przedramię: skręt (pronacja) w zwykłym skórowaniu zwęża kończynę, w DQS zachowuje objętość
const DQS_SETS = [LEG, ...['l', 'r'].map((s) => new Set([`farm${s}`, `rad${s}`, `hand${s}`].map((k) => IDX[k])))];
/** Per-vertex DQS share: only where (almost) all weight is on pelvis/leg segments — their joints share rotation centres. */
export function dqsAttribute(indices, weights) {
  const n = weights.length / 4, out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const set of DQS_SETS) {
      let x = 0;
      for (let j = 0; j < 4; j++) if (set.has(indices[i * 4 + j])) x += weights[i * 4 + j];
      s = Math.max(s, x);
    }
    const t = THREE.MathUtils.clamp((s - 0.85) / 0.13, 0, 1);
    out[i] = t * t * (3 - 2 * t);
  }
  return out;
}
