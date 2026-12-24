import { test, expect } from 'vitest';
import * as THREE from 'three';
import { SEGMENTS } from '../src/exercise/rig.js';
import { dqsAttribute, bellyAttribute, bulgeFor, patchDeform, BULGE_RE } from '../src/exercise/deform.js';

const I = (k) => SEGMENTS.indexOf(k);

test('DQS share: 1 for vertices weighted on the legs only, 0 on the trunk', () => {
  const indices = new Uint16Array([I('thighl'), I('shankl'), 0, 0, I('thorax'), I('pelvis'), 0, 0]);
  const weights = new Float32Array([0.6, 0.4, 0, 0, 0.7, 0.3, 0, 0]);
  const d = dqsAttribute(indices, weights);
  expect(d[0]).toBeCloseTo(1);
  expect(d[1]).toBeCloseTo(0);
});

test('belly weight: zero at both ends of the long axis, maximum mid-belly', () => {
  const g = new THREE.CylinderGeometry(0.04, 0.04, 0.4, 16, 20, true);
  const vs = [];
  for (let i = 0; i < g.attributes.position.count; i++) vs.push(new THREE.Vector3().fromBufferAttribute(g.attributes.position, i));
  const { belly, dir } = bellyAttribute(g, vs, 1);
  let top = 0, mid = 0;
  vs.forEach((v, i) => {
    if (Math.abs(v.y) > 0.199) top = Math.max(top, belly[i]);
    if (Math.abs(v.y) < 0.011) mid = Math.max(mid, belly[i]);
  });
  expect(top).toBeLessThan(1e-3);
  expect(mid).toBeGreaterThan(0.005);
  expect(dir.length).toBe(vs.length * 3);
});

test('bulge only for muscles with research numbers', () => {
  expect(bulgeFor(null)).toBe(0);
  expect(bulgeFor(0)).toBe(0);
  expect(bulgeFor(70)).toBeCloseTo(0.32);
  expect(bulgeFor(140)).toBeCloseTo(0.32);
  expect(bulgeFor(35)).toBeGreaterThan(0.15);
  expect(BULGE_RE.test('vastus_lateralis_muscle')).toBe(true);
  expect(BULGE_RE.test('rectus_abdominis_muscle')).toBe(false);
});

test('patchDeform chains the previous shader patch and program key', () => {
  const m = new THREE.MeshPhysicalMaterial();
  let called = 0;
  m.onBeforeCompile = () => { called++; };
  m.customProgramCacheKey = () => 'tissue:muscle';
  patchDeform(m);
  const sh = { uniforms: {}, vertexShader: '#include <skinning_pars_vertex>\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <skinning_vertex>', fragmentShader: '' };
  m.onBeforeCompile(sh, null);
  expect(called).toBe(1);
  expect(sh.vertexShader).toContain('dqAdd');
  expect(sh.uniforms.uBulge).toBe(m.userData.uBulge);
  expect(m.customProgramCacheKey()).toBe('tissue:muscle|deform');
});
