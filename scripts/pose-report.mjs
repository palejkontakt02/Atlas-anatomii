// Raport pozy ćwiczenia bez przeglądarki: wysokości punktów ciała w kluczowych chwilach ruchu
// i ostrzeżenia (stopa w powietrzu, dłoń nad podłogą w podporze, ciało nad ławką).
//   node scripts/pose-report.mjs data/exercises/<id>.json [--json plik.json] [--times 0,0.5,1]
// Z --json zapisuje pozycje stawów do rysowania (scripts/pose-sheet.py).
import fs from 'node:fs';
import * as THREE from 'three';
import { parseExercise, poseAngles, validateExercise, phaseAt } from '../src/exercise/exercise-data.js';
import { parseStructures } from '../src/structures.js';
import { createRig, createSupport, applyPose, contactHeights, contactWorld } from '../src/exercise/pose.js';

const file = process.argv[2];
if (!file) { console.error('użycie: node scripts/pose-report.mjs data/exercises/<id>.json'); process.exit(2); }
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const rest = JSON.parse(fs.readFileSync(new URL('../src/exercise/rig-rest.json', import.meta.url), 'utf8'));
const ex = parseExercise(JSON.parse(fs.readFileSync(file, 'utf8')));
const structures = parseStructures(fs.readFileSync(new URL('../data/structures.csv', import.meta.url), 'utf8'));
const errors = validateExercise(ex, structures);
for (const e of errors) console.log(`BŁĄD danych: ${e}`);

const keyTimes = new Set([0, 1]);
for (const pts of Object.values(ex.angles)) for (const [t] of pts) keyTimes.add(t);
const times = arg('--times') ? arg('--times').split(',').map(Number) : [...keyTimes].sort((a, b) => a - b);

const rig = createRig(rest);
const state = createSupport(ex);
const BONES = ['pelvis', 'thorax', 'head', 'thighl', 'shankl', 'footl', 'thighr', 'shankr', 'footr', 'uarml', 'farml', 'uarmr', 'farmr', 'handl', 'handr'];
const frames = [];
const f2 = (x) => (x * 100).toFixed(0).padStart(4);
const v = new THREE.Vector3();
let warnings = 0;
const pinStart = {};
console.log(`${ex.id}: ${ex.name.pl} | podparcie ${state.support.type}${state.support.height ? ` ${state.support.height} m` : ''} | pin ${state.pin}`);
console.log('wysokości w cm nad podłogą. kolumny: pięta L/P, śródstopie L/P, palce L/P, kolano L/P, dłoń L/P, łokieć L/P, krzyż, łopatka, klatka, głowa(czubek), miednica(środek)');
for (const t of times) {
  const A = applyPose(rig, poseAngles(ex, t), state);
  const h = contactHeights(rig);
  const row = [h.heell, h.heelr, h.balll, h.ballr, h.toel, h.toer, h.kneel, h.kneer, h.handl, h.handr, h.elbowl, h.elbowr, h.sacrum, Math.min(h.scapulal, h.scapular), h.chest, h.headTop, rig.root.position.y].map(f2).join(' ');
  const low = Object.entries(h).filter(([n, y]) => y - (state.ground[n] || 0) < 0.012).map(([n]) => n);
  console.log(`t=${t.toFixed(2)} [${phaseAt(ex, Math.min(t, 0.9999)).id}] ${row} | styka się: ${low.join(', ')}`);
  const solved = state.level.map((l) => `${l.adjust}=${(LIMB(A, l.adjust)).toFixed(0)}°`).join(' ');
  if (solved) console.log(`        level: ${solved}`);
  // ostrzeżenia
  const warn = (m) => { warnings++; console.log(`        UWAGA: ${m}`); };
  for (const l of state.level) {
    const ya = groupY(l.a), yb = groupY(l.b);
    if (Math.abs(ya - yb - l.offset) > 0.015) warn(`level ${l.a}/${l.b}: brak rozwiązania, różnica ${(100 * (ya - yb - l.offset)).toFixed(1)} cm (zmień kąty wyjściowe albo range)`);
  }
  for (const s of ['l', 'r']) {
    const g = state.ground[`heel${s}`] || 0;
    const heel = h[`heel${s}`] - g, ball = h[`ball${s}`] - g, toe = h[`toe${s}`] - (state.ground[`toe${s}`] || 0);
    const near = Math.min(heel, ball, toe);
    if (near > 0.015 && near < 0.12 && state.support.type !== 'hang') warn(`stopa ${s}: wisi ${(near * 100).toFixed(1)} cm nad podłożem (zamierzone tylko przy uniesionej nodze)`);
  }
  for (const p of ['handl', 'handr', 'heell', 'heelr', 'sacrum']) {
    contactWorld(rig, p, v);
    if (!pinStart[p]) pinStart[p] = v.clone();
  }
  const joints = {};
  for (const b of BONES) joints[b] = rig.bones[b].getWorldPosition(new THREE.Vector3()).toArray();
  for (const n of Object.keys(rig.contacts)) joints[`c_${n}`] = contactWorld(rig, n, new THREE.Vector3()).toArray();
  frames.push({ t, phase: phaseAt(ex, Math.min(t, 0.9999)).id, joints });
}
function LIMB(A, k) { return A[k] ?? A[`${k}_l`]; }
function groupY(name) {
  const G = { feet: ['heell', 'heelr', 'balll', 'ballr'], footl: ['heell', 'balll'], footr: ['heelr', 'ballr'], toes: ['toel', 'toer'], hands: ['handl', 'handr'], knees: ['kneel', 'kneer'], pelvis: ['sacrum', 'pelvisFront'], seat: ['ischiuml', 'ischiumr'] }[name] || [name];
  return G.reduce((a, n) => a + contactWorld(rig, n, v).y, 0) / G.length;
}
console.log(errors.length || warnings ? `RAZEM: ${errors.length} błędów danych, ${warnings} ostrzeżeń` : 'OK: brak błędów i ostrzeżeń');
if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify({ id: ex.id, name: ex.name.pl, support: state.support, platforms: state.platforms, frames }));
process.exit(errors.length ? 1 : 0);
