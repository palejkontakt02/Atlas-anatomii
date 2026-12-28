// Przegląd wszystkich ćwiczeń po zmianie silnika: przypięte stopy, niespełnione warunki level,
// różnica między kolanem z danych a kolanem po przypięciu stopy, błędy liczbowe.
//   node scripts/pose-audit.mjs
import fs from 'node:fs';
import * as THREE from 'three';
import { parseExercise, poseAngles } from '../src/exercise/exercise-data.js';
import { createRig, createSupport, applyPose, contactWorld, groupY } from '../src/exercise/pose.js';

const rest = JSON.parse(fs.readFileSync(new URL('../src/exercise/rig-rest.json', import.meta.url), 'utf8'));
const dir = new URL('../data/exercises/', import.meta.url);
const q = new THREE.Quaternion();
let flagged = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json') && x !== 'index.json').sort()) {
  const ex = parseExercise(JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8')));
  const rig = createRig(rest), st = createSupport(ex);
  const notes = [];
  let kneeDiff = 0, levelMiss = 0, nan = false, sink = 0;
  for (let i = 0; i <= 20; i++) {
    const A = applyPose(rig, poseAngles(ex, i / 20), st);
    for (const s of ['l', 'r']) {
      if (!st.plant[s]) continue;
      const k = THREE.MathUtils.radToDeg(2 * Math.acos(Math.min(1, Math.abs(q.copy(rig.bones[`shank${s}`].quaternion).w))));
      kneeDiff = Math.max(kneeDiff, Math.abs(k - A[`knee_${s}`]));
    }
    for (const l of st.level) levelMiss = Math.max(levelMiss, Math.abs(groupY(rig, l.a) - groupY(rig, l.b) - l.offset));
    for (const n of Object.keys(rig.contacts)) {
      const y = contactWorld(rig, n).y;
      if (!Number.isFinite(y)) nan = true;
      sink = Math.max(sink, (st.ground[n] || 0) - y);
    }
  }
  if (nan) notes.push('NaN');
  if (kneeDiff > 12) notes.push(`kolano po przypięciu różni się o ${kneeDiff.toFixed(0)}°`);
  if (levelMiss > 0.02) notes.push(`level niespełniony o ${(levelMiss * 100).toFixed(1)} cm`);
  if (sink > 0.03) notes.push(`punkt ${(sink * 100).toFixed(1)} cm pod podłożem`);
  if (notes.length) flagged++;
  console.log(`${ex.id.padEnd(34)} stopy: ${(Object.keys(st.plant).join('') || '-').padEnd(3)} pin: ${st.pin.padEnd(8)} ${notes.join('; ')}`);
}
console.log(`oznaczone: ${flagged}`);
