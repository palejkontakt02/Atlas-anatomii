// Przebieg wierzchołków po eksporcie z Blendera (przed kompresją):
//   node pipeline/vertex_pass.mjs            → build/raw/{bones,muscles}.vp.glb
// 1) siatki z płaskim cieniowaniem (rozspawane; w mięśniach już od 1,3 kopii na pozycję) → spawane,
//    gładkie normalne (kąt 60°: ostre krawędzie cienkich pasm i troczków zostają);
// 2) _AO: okluzja otoczenia per wierzchołek (mięśnie: względem kości i mięśni, bez domyślnie ukrytych
//    powięzi; kości: tylko względem kości);
// 3) _TDIST: w brzuścu odległość od ścięgna tej samej struktury (0 przy ścięgnie, 1 od 3 cm).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { isFlatShaded, weldSmooth, tendonDistance, ambientOcclusion, buildBvh, normalsPointInward } from './vertex-lib.mjs';

const RAW = 'build/raw';
// ONLY=bones przelicza same kości (ich okluzja nie zależy od mięśni).
const LAYERS = process.env.ONLY ? [process.env.ONLY] : ['bones', 'muscles'];
const HIDDEN = /(^|:)(fascia|peritoneum)$/;
const TENDON = /tendon|aponeuros|ligament|articular capsule|bursa|cartilage/;
const AO = { rays: Number(process.env.AO_RAYS || 20), maxDist: 0.04 };

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

const mat = (p) => (p.getMaterial()?.getName() || '').replace(/^atlas:/, '').toLowerCase();
const docs = {};
const prims = []; // {layer, node, prim, pos (świat), nrm}
let welded = 0;
for (const layer of LAYERS) {
  const doc = await io.read(`${RAW}/${layer}.glb`);
  docs[layer] = doc;
  const buffer = doc.getRoot().listBuffers()[0];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const M = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      let pos = Float32Array.from(prim.getAttribute('POSITION').getArray());
      if (isFlatShaded(pos, layer === 'muscles' ? 1.3 : 2.5)) {
        const w = weldSmooth({ pos, idx: prim.getIndices().getArray() }, 60);
        for (const s of prim.listSemantics()) if (s !== 'POSITION') prim.setAttribute(s, null);
        prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(w.pos).setBuffer(buffer));
        prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(w.nrm).setBuffer(buffer));
        prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(w.idx).setBuffer(buffer));
        pos = Float32Array.from(w.pos);
        welded++;
      }
      // do świata (eksport ma węzły bez transformacji, ale nie zakładamy tego)
      const nrm = Float32Array.from(prim.getAttribute('NORMAL').getArray());
      for (let i = 0; i < pos.length; i += 3) {
        const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
        pos[i] = M[0] * x + M[4] * y + M[8] * z + M[12];
        pos[i + 1] = M[1] * x + M[5] * y + M[9] * z + M[13];
        pos[i + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
      }
      prims.push({ layer, node, prim, pos, nrm, idx: prim.getIndices().getArray(), tissue: mat(prim) });
    }
  }
}
console.log(`spawane siatki: ${welded}`);

// BVH przesłon. Mięśnie: wszystko, co widać domyślnie (kości i mięśnie). Kości: tylko kości,
// bo po ukryciu warstwy mięśni szkielet nie może zostać przyciemniony („cień-duch”).
function bvhOf(list) {
  let nPos = 0, nIdx = 0;
  for (const p of list) { nPos += p.pos.length; nIdx += p.idx.length; }
  const allPos = new Float32Array(nPos), allIdx = new Uint32Array(nIdx);
  let op = 0, oi = 0;
  for (const p of list) {
    allPos.set(p.pos, op);
    for (let i = 0; i < p.idx.length; i++) allIdx[oi + i] = p.idx[i] + op / 3;
    op += p.pos.length; oi += p.idx.length;
  }
  const t0 = performance.now();
  const bvh = buildBvh(allPos, allIdx);
  console.log(`BVH: ${allIdx.length / 3} trójkątów, ${Math.round(performance.now() - t0)} ms`);
  return bvh;
}
const visible = prims.filter((p) => !HIDDEN.test(p.tissue));
const BVH = { bones: bvhOf(visible.filter((p) => p.layer === 'bones')) };
if (LAYERS.includes('muscles')) BVH.muscles = bvhOf(visible);

const u8 = (f) => Uint8Array.from(f, (x) => Math.round(Math.min(Math.max(x, 0), 1) * 255));
let done = 0, flipped = 0;
const total = prims.reduce((a, p) => a + p.pos.length / 3, 0);
const t1 = performance.now();
for (const p of prims) {
  const doc = docs[p.layer], buffer = doc.getRoot().listBuffers()[0];
  const bvh = BVH[p.layer];
  // normalne do środka bryły: okluzję liczymy w stronę przeciwną (samych normalnych nie zmieniamy)
  if (normalsPointInward(p.pos, p.nrm, [bvh], { maxDist: AO.maxDist })) { p.nrm = p.nrm.map((x) => -x); flipped++; }
  const ao = ambientOcclusion(p.pos, p.nrm, [bvh], AO);
  p.prim.setAttribute('_AO', doc.createAccessor().setType('SCALAR').setArray(u8(ao)).setNormalized(true).setBuffer(buffer));
  if (p.layer === 'muscles' && !TENDON.test(p.tissue)) {
    const tendons = prims.filter((q) => q.node === p.node && TENDON.test(q.tissue));
    let n = 0;
    for (const q of tendons) n += q.pos.length;
    const tp = new Float32Array(n);
    let o = 0;
    for (const q of tendons) { tp.set(q.pos, o); o += q.pos.length; }
    const td = tendonDistance(p.pos, tp, 0.03);
    p.prim.setAttribute('_TDIST', doc.createAccessor().setType('SCALAR').setArray(u8(td)).setNormalized(true).setBuffer(buffer));
  }
  done += p.pos.length / 3;
  if (Math.floor((done / total) * 10) > Math.floor(((done - p.pos.length / 3) / total) * 10)) {
    console.log(`AO ${Math.round((done / total) * 100)}% (${Math.round((performance.now() - t1) / 1000)} s)`);
  }
}
console.log(`odwrócone normalne (tylko do okluzji): ${flipped}`);
for (const layer of LAYERS) await io.write(`${RAW}/${layer}.vp.glb`, docs[layer]);
console.log('zapisano', LAYERS.map((l) => `${RAW}/${l}.vp.glb`).join(', '));
