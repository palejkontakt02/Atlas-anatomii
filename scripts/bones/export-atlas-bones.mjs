// Zrzut kości atlasu (pozycje w układzie świata i trójkąty) do dopasowania skanów:
//   node scripts/bones/export-atlas-bones.mjs <out.json> <pozycje.bin> <indeksy.bin>
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read('public/models/bones.glb');
const BONE = /^atlas:bones?(-\d+)?$/; // sama kość: chrząstki stawowe tej samej struktury nie są celem dopasowania
const index = [], chunks = [], tris = [];
let offset = 0, triOffset = 0;
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const M = node.getWorldMatrix();
  const parts = [], idx = [];
  let base = 0;
  const bonePrims = mesh.listPrimitives().filter((p) => BONE.test(p.getMaterial()?.getName() || ''));
  if (!bonePrims.length) continue; // sama chrząstka albo zęby
  for (const prim of bonePrims) {
    const a = prim.getAttribute('POSITION'), n = a.getCount(), out = new Float32Array(n * 3), v = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      a.getElement(i, v);
      out[i * 3] = M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12];
      out[i * 3 + 1] = M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13];
      out[i * 3 + 2] = M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14];
    }
    parts.push(out);
    const ind = prim.getIndices();
    if (ind) for (let i = 0; i < ind.getCount(); i++) idx.push(base + ind.getScalar(i));
    else for (let i = 0; i < n; i++) idx.push(base + i);
    base += n;
  }
  const count = parts.reduce((s, p) => s + p.length / 3, 0);
  index.push({ name: node.getName(), offset, count, triOffset, triCount: idx.length / 3, prims: bonePrims.length, extras: node.getExtras() });
  for (const p of parts) { chunks.push(Buffer.from(p.buffer)); offset += p.length / 3; }
  tris.push(Buffer.from(Uint32Array.from(idx).buffer)); triOffset += idx.length / 3;
}
writeFileSync(process.argv[2], JSON.stringify(index));
writeFileSync(process.argv[3], Buffer.concat(chunks));
writeFileSync(process.argv[4], Buffer.concat(tris));
console.log(`${index.length} kości, ${offset} wierzchołków`);
