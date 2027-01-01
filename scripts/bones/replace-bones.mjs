// Podmiana siatek kości atlasu na dopasowane skany (wynik scripts/bones/fit_all.py):
//   node scripts/bones/replace-bones.mjs <katalog z *.pos i *.idx> <wyjście.glb>
// Nazwy węzłów, materiały i dane dodatkowe zostają; wymieniana jest sama geometria. Po podmianie okluzja (_AO)
// liczona jest od nowa dla całej warstwy, tak jak w pipeline/vertex_pass.mjs (kości tylko względem kości).
import { existsSync, readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Matrix4, Vector3 } from 'three';
import { ambientOcclusion, buildBvh, normalsPointInward } from '../../pipeline/vertex-lib.mjs';

const [dir, out] = process.argv.slice(2);
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read('public/models/bones.glb');
const buffer = doc.getRoot().listBuffers()[0];

function smoothNormals(pos, idx) {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; // ważone polem trójkąta
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

const prims = []; // { prim, pos (świat), nrm, idx }
let replaced = 0;
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const M = node.getWorldMatrix();
  const file = `${dir}/${node.getName()}`;
  // kość parzysta tylko razem z drugą stroną: szkielet ma zostać symetryczny w szczegółowości
  const twin = node.getName().replace(/__(l|r)$/, (_, side) => `__${side === 'l' ? 'r' : 'l'}`);
  if (existsSync(`${file}.pos`) && existsSync(`${dir}/${twin}.pos`)) {
    const pb = readFileSync(`${file}.pos`), ib = readFileSync(`${file}.idx`);
    const pos = new Float32Array(pb.buffer.slice(pb.byteOffset, pb.byteOffset + pb.byteLength));
    const idx = new Uint32Array(ib.buffer.slice(ib.byteOffset, ib.byteOffset + ib.byteLength));
    // skan jest w układzie świata; węzeł ma własne przekształcenie (dekwantyzacja), więc wracamy do układu węzła
    const inv = new Matrix4().fromArray(M).invert(), v3 = new Vector3();
    for (let i = 0; i < pos.length; i += 3) { v3.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(inv); pos[i] = v3.x; pos[i + 1] = v3.y; pos[i + 2] = v3.z; }
    // wymieniamy tylko kość; chrząstki stawowe i krążki tej samej struktury (osobne materiały) zostają
    const bone = mesh.listPrimitives().filter((p) => /^atlas:bones?(-\d+)?$/.test(p.getMaterial()?.getName() || ''));
    const [first, ...rest] = bone;
    for (const p of rest) mesh.removePrimitive(p);
    for (const s of first.listSemantics()) first.setAttribute(s, null);
    first.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer));
    first.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(smoothNormals(pos, idx)).setBuffer(buffer));
    first.setIndices(doc.createAccessor().setType('SCALAR').setArray(idx).setBuffer(buffer));
    node.setExtras({ ...node.getExtras(), scan: 'BoneHub Visible Human' });
    replaced++;
  }
  for (const prim of mesh.listPrimitives()) {
    const pos = Float32Array.from(prim.getAttribute('POSITION').getArray());
    const nrm = Float32Array.from(prim.getAttribute('NORMAL').getArray());
    const pa = prim.getAttribute('POSITION'), na = prim.getAttribute('NORMAL'), v = [0, 0, 0];
    for (let i = 0; i < pa.getCount(); i++) { // wartości po dekwantyzacji, w układzie świata
      pa.getElement(i, v);
      pos[i * 3] = M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12];
      pos[i * 3 + 1] = M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13];
      pos[i * 3 + 2] = M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14];
      na.getElement(i, v);
      const l = Math.hypot(...v) || 1;
      nrm[i * 3] = v[0] / l; nrm[i * 3 + 1] = v[1] / l; nrm[i * 3 + 2] = v[2] / l;
    }
    const ind = prim.getIndices();
    const idx = new Uint32Array(ind.getCount());
    for (let i = 0; i < idx.length; i++) idx[i] = ind.getScalar(i);
    prims.push({ prim, pos, nrm, idx });
  }
}
console.log(`podmienione kości: ${replaced}`);

let nPos = 0, nIdx = 0;
for (const p of prims) { nPos += p.pos.length; nIdx += p.idx.length; }
const allPos = new Float32Array(nPos), allIdx = new Uint32Array(nIdx);
let op = 0, oi = 0;
for (const p of prims) {
  allPos.set(p.pos, op);
  for (let i = 0; i < p.idx.length; i++) allIdx[oi + i] = p.idx[i] + op / 3;
  op += p.pos.length; oi += p.idx.length;
}
const bvh = buildBvh(allPos, allIdx);
console.log(`BVH: ${nIdx / 3} trójkątów`);
const AO = { rays: Number(process.env.AO_RAYS || 20), maxDist: 0.04 };
const u8 = (f) => Uint8Array.from(f, (x) => Math.round(Math.min(Math.max(x, 0), 1) * 255));
let done = 0;
for (const p of prims) {
  if (normalsPointInward(p.pos, p.nrm, [bvh], { maxDist: AO.maxDist })) p.nrm = p.nrm.map((x) => -x);
  const ao = ambientOcclusion(p.pos, p.nrm, [bvh], AO);
  p.prim.setAttribute('_AO', doc.createAccessor().setType('SCALAR').setArray(u8(ao)).setNormalized(true).setBuffer(buffer));
  done += p.pos.length / 3;
}
console.log(`okluzja: ${done} wierzchołków`);
await io.write(out, doc);
