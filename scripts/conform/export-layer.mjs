// Zrzut warstwy modelu do obróbki w Pythonie (pozycje w układzie świata, trójkąty, materiał każdej części):
//   node scripts/conform/export-layer.mjs <plik.glb> <prefiks wyjścia>
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const [file, out] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(file);
const index = [], posChunks = [], idxChunks = [];
let vOff = 0, tOff = 0;
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const M = node.getWorldMatrix();
  mesh.listPrimitives().forEach((prim, k) => {
    const a = prim.getAttribute('POSITION'), n = a.getCount(), pos = new Float32Array(n * 3), v = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      a.getElement(i, v);
      pos[i * 3] = M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12];
      pos[i * 3 + 1] = M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13];
      pos[i * 3 + 2] = M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14];
    }
    const ind = prim.getIndices(), idx = new Uint32Array(ind.getCount());
    for (let i = 0; i < idx.length; i++) idx[i] = ind.getScalar(i);
    index.push({ node: node.getName(), prim: k, material: (prim.getMaterial()?.getName() || '').replace(/^atlas:/, ''), vOff, vCount: n, tOff, tCount: idx.length / 3 });
    posChunks.push(Buffer.from(pos.buffer)); idxChunks.push(Buffer.from(idx.buffer));
    vOff += n; tOff += idx.length / 3;
  });
}
writeFileSync(`${out}.json`, JSON.stringify(index));
writeFileSync(`${out}.pos`, Buffer.concat(posChunks));
writeFileSync(`${out}.idx`, Buffer.concat(idxChunks));
console.log(`${file}: ${index.length} części, ${vOff} wierzchołków`);
