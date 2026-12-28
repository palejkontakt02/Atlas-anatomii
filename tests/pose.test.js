import { test, expect } from 'vitest';
import fs from 'node:fs';
import * as THREE from 'three';
import { createRig, expandAngles, applyPose, createSupport, contactWorld, contactHeights, ANGLE_KEYS } from '../src/exercise/pose.js';

const rest = JSON.parse(fs.readFileSync('src/exercise/rig-rest.json', 'utf8'));
const pose = (angles, exercise = {}) => {
  const rig = createRig(rest);
  const state = createSupport(exercise);
  applyPose(rig, angles, state);
  return { rig, state, h: contactHeights(rig), at: (n) => contactWorld(rig, n, new THREE.Vector3()) };
};

test('rest pose: all zeros stands on flat feet', () => {
  const { h, at } = pose({});
  expect(Math.min(...Object.values(h))).toBeCloseTo(0, 5);
  expect(h.heell).toBeCloseTo(0, 3);
  expect(h.balll).toBeCloseTo(0, 3);
  expect(at('headTop').y).toBeGreaterThan(1.65);
});

test('trunk shortcut: squat keeps both feet flat and lowers the pelvis', () => {
  const { h, at, rig } = pose({ trunk: 34, lumbar: 10, knee: 120, ankle: 30 });
  for (const k of ['heell', 'balll', 'heelr', 'ballr']) expect(Math.abs(h[k])).toBeLessThan(0.004);
  expect(rig.root.position.y).toBeLessThan(0.5);
  expect(at('headTop').y).toBeLessThan(1.25);
  const A = expandAngles({ trunk: 34, lumbar: 10, knee: 120, ankle: 30 });
  expect(A.hip_l).toBeCloseTo(34 - 10 + 120 - 30);
  expect(A.rootPitch).toBeCloseTo(24);
});

test('sides: bare key drives both sides, _l/_r overrides one', () => {
  const A = expandAngles({ knee: 40, knee_r: 90, shoulderAbd_l: 30 });
  expect([A.knee_l, A.knee_r]).toEqual([40, 90]);
  expect([A.shoulderAbd_l, A.shoulderAbd_r]).toEqual([30, 0]);
  expect(ANGLE_KEYS).toContain('hipRot_r');
});

test('abduction is mirrored: both arms and legs move away from the midline', () => {
  const zero = pose({});
  const { at } = pose({ shoulderAbd: 90, hipAbd: 30 });
  expect(at('handl').x).toBeGreaterThan(zero.at('handl').x + 0.3);
  expect(at('handr').x).toBeLessThan(zero.at('handr').x - 0.3);
  expect(at('handl').x).toBeCloseTo(-at('handr').x, 2);
  expect(at('handl').y).toBeCloseTo(at('handr').y, 3);
  expect(at('heell').x).toBeGreaterThan(zero.at('heell').x + 0.2);
  expect(at('heelr').x).toBeCloseTo(-at('heell').x, 2);
});

test('directions: flexion moves limbs forward, knee flexion moves the foot back, lumbarSide bends left', () => {
  const zero = pose({}, { pin: 'pelvis' });
  expect(pose({ shoulder: 90 }, { pin: 'pelvis' }).at('handl').z).toBeGreaterThan(zero.at('handl').z + 0.4);
  expect(pose({ hip_l: 90 }, { pin: 'pelvis' }).at('kneel').z).toBeGreaterThan(zero.at('kneel').z + 0.3);
  expect(pose({ knee_l: 90 }, { pin: 'footr' }).at('heell').z).toBeLessThan(zero.at('heell').z - 0.25);
  expect(pose({ elbow: 90 }, { pin: 'pelvis' }).at('handl').z).toBeGreaterThan(zero.at('handl').z + 0.2);
  expect(pose({ lumbarSide: 30 }, { pin: 'pelvis' }).at('headTop').x).toBeGreaterThan(0.1);
  expect(pose({ lumbar: 40 }, { pin: 'pelvis' }).at('headTop').z).toBeGreaterThan(0.2);
  expect(pose({ ankle: -30 }).h.heell).toBeGreaterThan(0.04); // wspięcie na palce
});

test('floor support: lying supine rests on the back, prone on the front', () => {
  const sup = pose({ rootPitch: -90 }, { pin: 'pelvis' });
  expect(Math.min(...Object.values(sup.h))).toBeCloseTo(0, 5);
  expect(sup.at('chest').y).toBeGreaterThan(sup.at('scapulal').y + 0.15);
  expect(sup.at('headTop').y).toBeLessThan(0.3);
  const prone = pose({ rootPitch: 90 }, { pin: 'pelvis' });
  expect(prone.at('scapulal').y).toBeGreaterThan(prone.at('chest').y + 0.15);
});

test('bench and hang supports', () => {
  const bench = pose({ rootPitch: -90, hip: 0, knee: 0 }, { support: { type: 'bench', height: 0.45 }, pin: 'pelvis' });
  expect(Math.min(bench.h.sacrum, bench.h.scapulal, bench.h.headBack)).toBeCloseTo(0.45, 3);
  const hang = pose({ shoulder: 180 }, { support: { type: 'hang', height: 2.3 } });
  expect((hang.h.handl + hang.h.handr) / 2).toBeCloseTo(2.3, 4);
  expect(hang.h.toel).toBeGreaterThan(0.1);
});

test('pin: the pinned point does not slide between poses', () => {
  const rig = createRig(rest);
  const state = createSupport({ pin: 'feet' });
  applyPose(rig, {}, state);
  const a = contactWorld(rig, 'heell', new THREE.Vector3()).clone();
  applyPose(rig, { trunk: 30, knee: 90, ankle: 25 }, state);
  const b = contactWorld(rig, 'heell', new THREE.Vector3());
  expect(b.x).toBeCloseTo(a.x, 3);
  expect(b.z).toBeCloseTo(a.z, 2);
});

test('level: plank pitch is solved so hands and toes share the floor', () => {
  const ex = { pin: 'hands', level: [{ adjust: 'rootPitch', a: 'hands', b: 'toes' }] };
  const { h, rig } = pose({ rootPitch: 80, shoulder: 80, ankle: -10 }, ex);
  expect(Math.abs((h.handl + h.handr) / 2 - (h.toel + h.toer) / 2)).toBeLessThan(0.003);
  expect(Math.min(...Object.values(h))).toBeCloseTo(0, 4);
  expect(rig.root.position.y).toBeGreaterThan(0.2);
});

test('level: a limb key adjusts both sides, a sided key one side', () => {
  const ex = { pin: 'footl', level: [{ adjust: 'knee_r', a: 'balll', b: 'toer' }] };
  const { h } = pose({ hip_l: 80, knee_l: 90, ankle_l: 10, hip_r: -20, knee_r: 70, ankle_r: -30 }, ex);
  expect(Math.abs(h.balll - h.toer)).toBeLessThan(0.004);
});

test('platforms: one foot on a box, the body rests on the higher support', () => {
  const ex = { pin: 'footl', support: { type: 'floor', platforms: [{ points: ['footl'], height: 0.3 }] } };
  const { h } = pose({ hip_l: 60, knee_l: 70, ankle_l: 10 }, ex);
  expect(Math.min(h.heell, h.balll)).toBeCloseTo(0.3, 2);
  expect(h.heelr).toBeGreaterThan(-0.001);
});

test('level offset: back on the bench and feet on the floor', () => {
  const ex = { pin: 'pelvis', support: { type: 'bench', height: 0.4 }, level: [{ adjust: 'knee', a: 'scapulal', b: 'toes', offset: 0.4, range: 60 }] };
  const { h } = pose({ rootPitch: -90, hip: -15, knee: 80, ankle: 0 }, ex);
  expect(h.scapulal - (h.toel + h.toer) / 2).toBeCloseTo(0.4, 2);
});

test('forearm and wrist: pronation turns the palm back, wrist extension follows the back of the hand', () => {
  const dir = (angles) => { const p = pose(angles, { pin: 'pelvis' }); return p.at('fingersl').sub(p.at('wristl')); };
  expect(dir({ wrist: -60 }).z).toBeLessThan(-0.08); // supinated: the back of the hand faces backwards
  expect(dir({ pronation: 170, wrist: -60 }).z).toBeGreaterThan(0.1); // pronated: it faces forwards
  const l = pose({ pronation: 90 }, { pin: 'pelvis' }), z = pose({}, { pin: 'pelvis' });
  expect(l.at('handl').x).toBeLessThan(z.at('handl').x); // palm turns towards the body on both sides
  expect(l.at('handr').x).toBeGreaterThan(z.at('handr').x);
});

// --- silnik v3: płynne krzywe, obręcz barkowa, chwyt, przypięte stopy ---
import { sampleCurve, exerciseAngles, autoGrip } from '../src/exercise/pose.js';

test('sampleCurve passes through keys, never overshoots and keeps moving through a middle key', () => {
  const pts = [[0, 0], [0.25, 30], [0.5, 90], [0.75, 90], [1, 0]];
  for (const [t, v] of pts) expect(sampleCurve(pts, t)).toBeCloseTo(v, 6);
  let prev = 0;
  for (let t = 0; t <= 0.5; t += 0.01) { const v = sampleCurve(pts, t); expect(v).toBeGreaterThanOrEqual(prev - 1e-9); expect(v).toBeLessThanOrEqual(90 + 1e-9); prev = v; }
  for (let t = 0.5; t <= 0.75; t += 0.01) expect(sampleCurve(pts, t)).toBeCloseTo(90, 6); // plateau zostaje płaskie
  // przy klatce 0.25 ruch nie staje (dawny smoothstep zatrzymywał go na każdej klatce)
  expect(sampleCurve(pts, 0.26) - sampleCurve(pts, 0.25)).toBeGreaterThan(1);
});

test('shoulder girdle: raising the arm overhead lifts the shoulder joint, the arm direction stays as given', () => {
  const down = pose({}), up = pose({ shoulder: 170 });
  const sh = (p) => p.rig.bones.uarml.getWorldPosition(new THREE.Vector3());
  expect(sh(up).y - sh(down).y).toBeGreaterThan(0.03);
  const dir = up.rig.bones.farml.getWorldPosition(new THREE.Vector3()).sub(sh(up)).normalize();
  expect(dir.y).toBeGreaterThan(0.95); // ramię nadal pionowo w górę, jak w danych
  const shrug = pose({ scapElev: 20 });
  expect(sh(shrug).y - sh(down).y).toBeGreaterThan(0.03);
});

test('trunk flexion is spread over the lumbar spine', () => {
  const { rig } = pose({ lumbar: 60 });
  const ang = (b) => THREE.MathUtils.radToDeg(2 * Math.acos(Math.abs(rig.bones[b].quaternion.w)));
  expect(ang('spl') + ang('spu') + ang('thorax')).toBeCloseTo(60, 3);
  expect(Math.max(ang('spl'), ang('spu'), ang('thorax'))).toBeLessThan(25);
});

test('grip curls the fingers; equipment in the hands closes them by default', () => {
  const open = pose({}), fist = pose({ grip: 1 });
  const tip = (p) => p.rig.bones.f3bl.getWorldPosition(new THREE.Vector3()).distanceTo(p.rig.bones.handl.getWorldPosition(new THREE.Vector3()));
  expect(tip(fist)).toBeLessThan(tip(open));
  const ex = { angles: { elbow: [[0, 0], [1, 90]] }, equipment: [{ type: 'dumbbells', side: 'r' }] };
  expect(autoGrip(ex)).toEqual({ l: 0, r: 0.92 });
  expect(exerciseAngles(ex, 0.5).grip_r).toBeCloseTo(0.92);
  expect(exerciseAngles({ ...ex, angles: { grip: [[0, 0.3], [1, 0.3]] } }, 0.5).grip_r).toBeCloseTo(0.3);
});

test('planted feet: wide squat keeps both feet flat and in place through the whole movement', () => {
  const ex = { angles: { trunk: [[0, 0], [0.5, 35], [1, 0]], knee: [[0, 0], [0.5, 100], [1, 0]], ankle: [[0, 0], [0.5, 25], [1, 0]], hipAbd: [[0, 18], [1, 18]], hipRot: [[0, 15], [1, 15]] } };
  const rig = createRig(rest), state = createSupport(ex);
  const heel = [], ys = [];
  let low = Infinity;
  for (let i = 0; i <= 10; i++) {
    applyPose(rig, exerciseAngles(ex, i / 10), state);
    heel.push(contactWorld(rig, 'heell', new THREE.Vector3()));
    ys.push(contactWorld(rig, 'balll', new THREE.Vector3()).y, heel[i].y);
    low = Math.min(low, rig.root.position.y);
  }
  expect(Object.keys(state.plant).sort()).toEqual(['l', 'r']);
  for (const p of heel) expect(p.distanceTo(heel[0])).toBeLessThan(0.004);
  for (const y of ys) expect(Math.abs(y)).toBeLessThan(0.004);
  expect(low).toBeLessThan(0.75); // biodra faktycznie zeszły
});

test('a foot that leaves the floor is not planted, and the standing foot becomes the pin', () => {
  const ex = { angles: { hip_l: [[0, 0], [0.5, 80], [1, 0]], knee_l: [[0, 0], [0.5, 90], [1, 0]] } };
  const rig = createRig(rest), state = createSupport(ex);
  applyPose(rig, exerciseAngles(ex, 0.5), state);
  expect(Object.keys(state.plant)).toEqual(['r']);
  expect(state.pin).toBe('footr');
  expect(contactWorld(rig, 'heell', new THREE.Vector3()).y).toBeGreaterThan(0.1);
});
