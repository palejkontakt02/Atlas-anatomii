// Pozycja spoczynkowa szkieletu ruchu z modelu kości: środki stawów i punkty podparcia ciała.
//   node scripts/build-rig.mjs   → src/exercise/rig-rest.json
// Silnik ruchu (przeglądarka i narzędzia Node) czyta ten plik, więc obie strony liczą tę samą pozę.
import fs from 'node:fs';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { findJoints } from '../src/exercise/rig.js';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read('public/models/bones.glb');
const meshes = [];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const M = new THREE.Matrix4().fromArray(node.getWorldMatrix());
  for (const prim of mesh.listPrimitives()) {
    const acc = prim.getAttribute('POSITION'), n = acc.getCount(), arr = new Float32Array(n * 3), el = [];
    for (let i = 0; i < n; i++) { acc.getElement(i, el); arr[i * 3] = el[0]; arr[i * 3 + 1] = el[1]; arr[i * 3 + 2] = el[2]; }
    meshes.push({ name: node.getName(), matrixWorld: M, geometry: { attributes: { position: new THREE.BufferAttribute(arr, 3) } } });
  }
}
const J = findJoints(meshes);
const verts = (re) => {
  const out = [], v = new THREE.Vector3();
  for (const m of meshes) {
    if (!re.test(m.name)) continue;
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) out.push(v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld).clone());
  }
  if (!out.length) throw new Error(`brak kości: ${re}`);
  return out;
};
const mean = (vs) => vs.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(vs.length);
const ext = (vs, axis, sign) => vs.reduce((a, v) => (sign * v[axis] > sign * a[axis] ? v : a), vs[0]);
const PAD = 0.02; // tkanki miękkie nad kością
const contacts = {};
const add = (name, bone, p) => { contacts[name] = { bone, p: p.toArray().map((x) => +x.toFixed(4)) }; };
for (const s of ['l', 'r']) {
  const sx = s === 'l' ? 1 : -1;
  const foot = verts(new RegExp(`^(calcaneus|talus|navicular_bone|cuboid_bone|\\w*cuneiform_bone|\\w*metatarsal_bone|\\w*_finger_of_foot)__${s}$`));
  const soleY = ext(foot, 'y', -1).y - 0.012;
  const cal = verts(new RegExp(`^calcaneus__${s}$`)), meta = verts(new RegExp(`^\\w*metatarsal_bone__${s}$`)), toes = verts(new RegExp(`^\\w*_finger_of_foot__${s}$`));
  const cx = mean(foot).x;
  add(`heel${s}`, `foot${s}`, new THREE.Vector3(mean(cal).x, soleY, ext(cal, 'z', -1).z + 0.015));
  add(`ball${s}`, `foot${s}`, new THREE.Vector3(cx, soleY, ext(meta, 'z', 1).z - 0.01));
  add(`toe${s}`, `foot${s}`, new THREE.Vector3(cx, soleY + 0.01, ext(toes, 'z', 1).z));
  const pat = verts(new RegExp(`^patella__${s}$`));
  add(`knee${s}`, `shank${s}`, mean(pat).setZ(ext(pat, 'z', 1).z + 0.012));
  const mc = verts(new RegExp(`^\\w*metacarpal_bone__${s}$`)), fingers = verts(new RegExp(`^\\w*_finger_of_hand__${s}$`));
  add(`hand${s}`, `hand${s}`, mean(mc).add(new THREE.Vector3(0, 0, 0.014))); // środek dłoni po stronie dłoniowej
  add(`fingers${s}`, `hand${s}`, ext(fingers, 'y', -1).clone().add(new THREE.Vector3(0, 0, 0.01)));
  add(`wrist${s}`, `hand${s}`, J[`wrist${s}`].clone().add(new THREE.Vector3(0, 0, 0.018))); // nasada dłoni
  add(`elbow${s}`, `farm${s}`, ext(verts(new RegExp(`^ulna__${s}$`)), 'y', 1).clone().add(new THREE.Vector3(0, 0, -0.012)));
  const hipB = verts(new RegExp(`^hip_bone__${s}$`)), fem = verts(new RegExp(`^femur__${s}$`));
  add(`ischium${s}`, 'pelvis', ext(hipB, 'y', -1).clone().add(new THREE.Vector3(0, -0.035, -0.02)));
  add(`trochanter${s}`, 'pelvis', ext(fem.filter((p) => p.y > J[`hip${s}`].y - 0.08), 'x', sx).clone().add(new THREE.Vector3(sx * 0.045, 0, 0)));
  const sc = verts(new RegExp(`^scapula__${s}$`));
  add(`scapula${s}`, 'thorax', mean(sc).setZ(ext(sc, 'z', -1).z - 0.03));
  add(`shoulderSide${s}`, 'thorax', J[`shoulder${s}`].clone().add(new THREE.Vector3(sx * 0.06, 0, 0)));
}
const sac = verts(/^sacrum$/);
add('sacrum', 'pelvis', mean(sac).setZ(ext(sac, 'z', -1).z - 0.035));
const ster = verts(/^(body_of_sternum|manubrium_of_sternum)$/);
add('chest', 'thorax', mean(ster).setZ(ext(ster, 'z', 1).z + 0.04));
const hipFront = verts(/^hip_bone__[lr]$/);
add('pelvisFront', 'pelvis', mean(hipFront).setX(0).setZ(ext(hipFront, 'z', 1).z + 0.025));
add('headBack', 'head', ext(verts(/^occipital_bone$/), 'z', -1).clone().add(new THREE.Vector3(0, 0, -0.008)));
add('headTop', 'head', ext(verts(/^parietal_bone/), 'y', 1).clone().add(new THREE.Vector3(0, 0.008, 0)));
add('forehead', 'head', ext(verts(/^frontal_bone$/), 'z', 1).clone().add(new THREE.Vector3(0, 0, 0.006)));
void PAD;
const joints = Object.fromEntries(Object.entries(J).map(([k, v]) => [k, v.toArray().map((x) => +x.toFixed(4))]));
fs.writeFileSync('src/exercise/rig-rest.json', `${JSON.stringify({ joints, contacts }, null, 1)}\n`);
console.log('stawy:', Object.keys(joints).length, 'punkty podparcia:', Object.keys(contacts).length);
console.log(JSON.stringify(joints)); console.log(JSON.stringify(contacts));
