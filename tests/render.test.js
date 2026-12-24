import { test, expect } from 'vitest';
import * as THREE from 'three';
import { pickQuality } from '../src/render/quality.js';
import { addFiberAttributes } from '../src/render/fibers.js';
import { createTissueMaterial, ensureTissueAttributes, tissueKind } from '../src/render/tissue.js';

test('quality: URL wins, otherwise touch devices get low', () => {
  expect(pickQuality('?quality=low', false)).toBe('low');
  expect(pickQuality('?quality=high', true)).toBe('high');
  expect(pickQuality('', true)).toBe('low');
  expect(pickQuality('', false)).toBe('high');
  expect(pickQuality('?quality=nonsense', false)).toBe('high');
});

test('fiber field on a cylinder: transverse coordinate constant along the axis', () => {
  const g = new THREE.CylinderGeometry(0.03, 0.03, 0.3, 16, 12, true);
  const mesh = new THREE.Mesh(g);
  mesh.name = 'test_muscle__l';
  mesh.userData = { part: 'belly' };
  const parent = new THREE.Group();
  parent.add(mesh);
  parent.updateMatrixWorld(true);
  addFiberAttributes([mesh]);
  const q = g.attributes.fiberQ, p = g.attributes.position;
  expect(q).toBeDefined();
  const byLine = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    if (!byLine.has(k)) byLine.set(k, []);
    byLine.get(k).push(i);
  }
  let checked = 0;
  for (const ids of byLine.values()) {
    if (ids.length < 3) continue;
    const x0 = q.getX(ids[0]), y0 = q.getY(ids[0]);
    for (const i of ids) { expect(q.getX(i)).toBeCloseTo(x0, 4); expect(q.getY(i)).toBeCloseTo(y0, 4); }
    const zs = ids.map((i) => q.getZ(i));
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(0.25);
    checked++;
  }
  expect(checked).toBeGreaterThan(10);
});

test('tissue material: fibers only for muscle/tendon at high quality', () => {
  const hi = createTissueMaterial('muscle', { color: '#6e2a24', quality: 'high' });
  const lo = createTissueMaterial('muscle', { color: '#6e2a24', quality: 'low' });
  const bone = createTissueMaterial('bone', { color: '#d9d0bd', quality: 'high' });
  const plain = createTissueMaterial('generic', { color: '#c0392b', quality: 'high' });
  expect('FIBERS' in hi.defines).toBe(true);
  expect('FIBERS' in lo.defines).toBe(false);
  expect('FIBERS' in bone.defines).toBe(false);
  expect('PORES' in bone.defines).toBe(true);
  expect(lo.clearcoat).toBe(0);
  expect(hi.clearcoat).toBeGreaterThan(0);
  expect(hi.customProgramCacheKey()).not.toBe(lo.customProgramCacheKey());
  expect(bone.customProgramCacheKey()).not.toBe(plain.customProgramCacheKey());
  expect(hi).toBeInstanceOf(THREE.MeshPhysicalMaterial);
});

test('tissue attributes: GLB _ao/_tdist are renamed, missing ones filled with 1', () => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
  g.setAttribute('_ao', new THREE.BufferAttribute(new Uint8Array([10, 20, 30]), 1, true));
  ensureTissueAttributes(g);
  expect(g.getAttribute('_ao')).toBeUndefined();
  expect(Array.from(g.getAttribute('aAO').array)).toEqual([10, 20, 30]);
  expect(Array.from(g.getAttribute('aTDist').array)).toEqual([255, 255, 255]);
  expect(g.getAttribute('aTDist').normalized).toBe(true);
});

test('tissueKind maps atlas meshes to materials', () => {
  expect(tissueKind('bones', 'other', 'bone')).toBe('bone');
  expect(tissueKind('bones', 'other', 'articular cartilage')).toBe('cartilage');
  expect(tissueKind('muscles', 'belly', 'flexion')).toBe('muscle');
  expect(tissueKind('muscles', 'tendon', 'tendon')).toBe('tendon');
  expect(tissueKind('vessels', 'other', 'artery')).toBe('generic');
});
