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
