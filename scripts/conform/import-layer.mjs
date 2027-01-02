// Wpisanie pozycji z generatora styków (scripts/conform/conform.py) z powrotem do warstwy modelu:
//   node scripts/conform/import-layer.mjs <wejście.glb> <pozycje.pos> <wyjście.glb>
// Kolejność części i wierzchołków musi być ta sama co w zrzucie z export-layer.mjs. Zmienione części dostają
// nowe normalne; pozostałe atrybuty (okluzja, odległość od ścięgna) zostają.
import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';

const [file, posFile, out] = process.argv.slice(2);
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(file);
const buffer = doc.getRoot().listBuffers()[0];
const raw = readFileSync(posFile);
const world = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
let off = 0, changed = 0, parts = 0;
const v3 = new Vector3(), e = [0, 0, 0];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const M = new Matrix4().fromArray(node.getWorldMatrix()), inv = M.clone().invert();
  for (const prim of mesh.listPrimitives()) {
    const a = prim.getAttribute('POSITION'), n = a.getCount();
    const local = new Float32Array(n * 3);
    let maxMove = 0;
    for (let i = 0; i < n; i++) {
      a.getElement(i, e);
      v3.set(e[0], e[1], e[2]).applyMatrix4(M);
      const o = (off + i) * 3;
      maxMove = Math.max(maxMove, Math.hypot(world[o] - v3.x, world[o + 1] - v3.y, world[o + 2] - v3.z));
      v3.set(world[o], world[o + 1], world[o + 2]).applyMatrix4(inv);
      local[i * 3] = v3.x; local[i * 3 + 1] = v3.y; local[i * 3 + 2] = v3.z;
    }
    off += n;
    parts++;
    if (maxMove < 5e-5) continue; // część bez zmian: zostaje bajt w bajt
    const ind = prim.getIndices(), nrm = new Float32Array(n * 3);
    for (let t = 0; t < ind.getCount(); t += 3) {
      const ia = ind.getScalar(t) * 3, ib = ind.getScalar(t + 1) * 3, ic = ind.getScalar(t + 2) * 3;
      const ux = local[ib] - local[ia], uy = local[ib + 1] - local[ia + 1], uz = local[ib + 2] - local[ia + 2];
      const vx = local[ic] - local[ia], vy = local[ic + 1] - local[ia + 1], vz = local[ic + 2] - local[ia + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      for (const k of [ia, ib, ic]) { nrm[k] += x; nrm[k + 1] += y; nrm[k + 2] += z; }
    }
    // zachowujemy zwrot dotychczasowych normalnych (część siatek ma odwrócone trójkąty)
    const old = prim.getAttribute('NORMAL');
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
      old.getElement(i, e);
      const s = (nrm[i * 3] * e[0] + nrm[i * 3 + 1] * e[1] + nrm[i * 3 + 2] * e[2]) < 0 ? -1 / l : 1 / l;
      nrm[i * 3] *= s; nrm[i * 3 + 1] *= s; nrm[i * 3 + 2] *= s;
    }
    prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(local).setBuffer(buffer));
    prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(nrm).setBuffer(buffer));
    changed++;
  }
}
if (off * 3 !== world.length) throw new Error(`liczba wierzchołków się nie zgadza: ${off} vs ${world.length / 3}`);
await io.write(out, doc);
console.log(`${file}: zmienione części ${changed} z ${parts}`);
