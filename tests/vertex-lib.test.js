import { test, expect } from 'vitest';
import { isFlatShaded, weldSmooth, tendonDistance, ambientOcclusion, buildBvh } from '../pipeline/vertex-lib.mjs';

// Rozspawany sześcian: 6 ścian × 4 wierzchołki = 24 wierzchołki na 8 pozycjach (jak eksport z płaskim cieniowaniem).
function splitCube() {
  const c = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
  const faces = [[0,3,2,1],[4,5,6,7],[0,1,5,4],[2,3,7,6],[1,2,6,5],[0,4,7,3]];
  const pos = [], idx = [];
  for (const f of faces) { const b = pos.length / 3; for (const v of f) pos.push(...c[v]); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
}

test('split cube is flat shaded, a welded one is not', () => {
  const cube = splitCube();
  expect(isFlatShaded(cube.pos)).toBe(true);
  const w = weldSmooth(cube, 180);
  expect(w.pos.length / 3).toBe(8);
  expect(isFlatShaded(w.pos)).toBe(false);
  for (let i = 0; i < 8; i++) expect(Math.hypot(w.nrm[i * 3], w.nrm[i * 3 + 1], w.nrm[i * 3 + 2])).toBeCloseTo(1, 5);
  expect(w.idx.length).toBe(cube.idx.length);
});

test('weldSmooth keeps hard edges below the angle', () => {
  const w = weldSmooth(splitCube(), 60); // ściany sześcianu pod 90°: krawędzie zostają twarde
  expect(w.pos.length / 3).toBe(24);
});

test('tendonDistance: 0 at the tendon, linear, 1 beyond maxDist', () => {
  const belly = new Float32Array([0, 0, 0, 0.015, 0, 0, 0.05, 0, 0]);
  const tendon = new Float32Array([0, 0, 0]);
  const d = tendonDistance(belly, tendon, 0.03);
  expect(d[0]).toBeCloseTo(0); expect(d[1]).toBeCloseTo(0.5); expect(d[2]).toBeCloseTo(1);
  expect(Array.from(tendonDistance(belly, new Float32Array(0), 0.03))).toEqual([1, 1, 1]);
});

test('ambient occlusion: inner corner is darker than an open floor', () => {
  // podłoga + ściana tworzą narożnik przy x=0
  const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
  const pos = new Float32Array([
    ...quad([-1, 0, -1], [-1, 0, 1], [1, 0, 1], [1, 0, -1]),
    ...quad([0, 0, -1], [0, 1, -1], [0, 1, 1], [0, 0, 1]),
  ]);
  const bvh = buildBvh(pos, null);
  const pts = new Float32Array([0.005, 0.001, 0, 0.9, 0.001, 0]);
  const nrm = new Float32Array([0, 1, 0, 0, 1, 0]);
  const ao = ambientOcclusion(pts, nrm, [bvh], { rays: 64, maxDist: 0.5 });
  expect(ao[0]).toBeLessThan(ao[1]);
  expect(ao[1]).toBeGreaterThan(0.9);
});

test('normalsPointInward detects a closed box with inward normals', async () => {
  const { normalsPointInward } = await import('../pipeline/vertex-lib.mjs');
  const w = weldSmooth(splitCube(), 60); // pudełko 1 m, normalne na zewnątrz
  const s = 0.02; // małe pudełko 2 cm, jak brzusiec
  const pos = w.pos.map((x) => x * s);
  const bvh = buildBvh(pos, w.idx);
  const inward = w.nrm.map((x) => -x);
  expect(normalsPointInward(pos, w.nrm, [bvh], { maxDist: 0.04 })).toBe(false);
  expect(normalsPointInward(pos, inward, [bvh], { maxDist: 0.04 })).toBe(true);
});
