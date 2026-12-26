// Silnik pozy (wersja 2 danych ćwiczeń): dowolna pozycja ciała w przestrzeni, kąty osobno dla lewej
// i prawej strony, trzy osie w biodrze, barku i tułowiu, podparcie na podłodze, ławce albo w zwisie.
// Czysta matematyka three.js: ten sam kod w przeglądarce i w narzędziach Node (scripts/pose-report.mjs).
//
// Układ modelu: +Y góra, +Z przód ciała, +X lewa strona. Kąty w stopniach, anatomicznie:
//   rootPitch   pochylenie miednicy w przód (90 = leżenie przodem / podpór, -90 = leżenie tyłem)
//   rootRoll    przechylenie na lewy bok (90 = leżenie na lewym boku), rootYaw obrót w lewo
//   rootLift    uniesienie całego ciała w metrach (wyskok), dodawane po podparciu
//   lumbar      zgięcie tułowia w przód, lumbarSide skłon w lewo, lumbarRot skręt w lewo
//   neck        zgięcie głowy w przód, neckSide skłon w lewo, neckRot skręt w lewo
//   hip         zgięcie biodra, hipAbd odwiedzenie, hipRot rotacja zewnętrzna
//   knee        zgięcie kolana, ankle zgięcie grzbietowe stopy (ujemne = wspięcie)
//   shoulder    zgięcie barku (ramię w przód i w górę), shoulderAbd odwiedzenie (przy zgięciu 90°
//               działa jak odwiedzenie poziome), shoulderRot rotacja zewnętrzna
//   elbow       zgięcie łokcia
//   pronation   obrót przedramienia: 0 = dłoń w przód (pozycja anatomiczna, podchwyt), 90 = chwyt neutralny
//               (kciuk w przód), 170 = nachwyt. wrist: zgięcie dłoniowe nadgarstka (ujemne = wyprost)
// Klucze stawów kończyn bez końcówki dotyczą obu stron; z _l / _r jednej strony (ma pierwszeństwo).
import * as THREE from 'three';
import { SEGMENTS } from './rig.js';

export const ROOT_KEYS = ['rootPitch', 'rootRoll', 'rootYaw', 'rootLift'];
export const TRUNK_KEYS = ['lumbar', 'lumbarSide', 'lumbarRot', 'neck', 'neckSide', 'neckRot'];
export const LIMB_KEYS = ['hip', 'hipAbd', 'hipRot', 'knee', 'ankle', 'shoulder', 'shoulderAbd', 'shoulderRot', 'elbow', 'pronation', 'wrist'];
export const SIDES = ['l', 'r'];
/** Wszystkie poprawne klucze kątów w danych ćwiczenia (wersja 2). */
export const ANGLE_KEYS = [...ROOT_KEYS, ...TRUNK_KEYS, 'trunk', ...LIMB_KEYS, ...LIMB_KEYS.flatMap((k) => SIDES.map((s) => `${k}_${s}`))];

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const rad = THREE.MathUtils.degToRad;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const qx = new THREE.Quaternion(), qy = new THREE.Quaternion(), qz = new THREE.Quaternion();
/** q = Rx(x) · Rz(z) · Ry(y): najpierw zgięcie, potem odwiedzenie i rotacja w osiach już zgiętej kości. */
function setXZY(q, x, z, y) {
  qx.setFromAxisAngle(X, x); qz.setFromAxisAngle(Z, z); qy.setFromAxisAngle(Y, y);
  return q.copy(qx).multiply(qz).multiply(qy);
}

/**
 * Szkielet z pozycji spoczynkowej (rig-rest.json): korzeń w środku między biodrami.
 * Zwraca { bones, skeleton, root, contacts: {nazwa: {bone, local}}, rest }.
 */
export function createRig(rest) {
  const J = Object.fromEntries(Object.entries(rest.joints).map(([k, a]) => [k, V(a)]));
  const hipMid = J.hipl.clone().add(J.hipr).multiplyScalar(0.5);
  const pivot = {
    pelvis: hipMid, thorax: J.l2, head: J.c1,
    thighl: J.hipl, shankl: J.kneel, footl: J.anklel, thighr: J.hipr, shankr: J.kneer, footr: J.ankler,
    uarml: J.shoulderl, farml: J.elbowl, uarmr: J.shoulderr, farmr: J.elbowr,
    radl: J.elbowl, handl: J.wristl, radr: J.elbowr, handr: J.wristr,
  };
  const parent = {
    thorax: 'pelvis', head: 'thorax', uarml: 'thorax', farml: 'uarml', uarmr: 'thorax', farmr: 'uarmr',
    radl: 'farml', handl: 'radl', radr: 'farmr', handr: 'radr',
    thighl: 'pelvis', shankl: 'thighl', footl: 'shankl', thighr: 'pelvis', shankr: 'thighr', footr: 'shankr',
  };
  const bones = {};
  for (const s of SEGMENTS) { bones[s] = new THREE.Bone(); bones[s].name = s; }
  for (const s of SEGMENTS) {
    if (parent[s]) {
      bones[parent[s]].add(bones[s]);
      bones[s].position.copy(pivot[s]).sub(pivot[parent[s]]);
    } else bones[s].position.copy(pivot[s]);
  }
  const root = bones.pelvis;
  root.updateMatrixWorld(true);
  const contacts = {};
  for (const [name, c] of Object.entries(rest.contacts)) contacts[name] = { bone: c.bone, local: V(c.p).sub(pivot[c.bone]) };
  // oś obrotu przedramienia: od łokcia do nadgarstka
  const twist = { l: J.wristl.clone().sub(J.elbowl).normalize(), r: J.wristr.clone().sub(J.elbowr).normalize() };
  return { twist, bones, root, skeleton: new THREE.Skeleton(SEGMENTS.map((s) => bones[s])), contacts, restRoot: hipMid.clone(), J };
}

/**
 * Pełny zestaw kątów (każdy staw kończyny osobno dla l i r) z wartości próbkowanych z danych.
 * Skrót „trunk” (stanie na płaskich stopach): pochylenie tułowia w świecie; z niego wynika
 * rootPitch = trunk − lumbar oraz zgięcie bioder tak, żeby stopy leżały płasko.
 */
export function expandAngles(a) {
  const out = {};
  for (const k of ROOT_KEYS) out[k] = a[k] || 0;
  for (const k of TRUNK_KEYS) out[k] = a[k] || 0;
  for (const k of LIMB_KEYS) for (const s of SIDES) out[`${k}_${s}`] = a[`${k}_${s}`] ?? a[k] ?? 0;
  if (a.trunk !== undefined) {
    out.trunk = a.trunk;
    out.rootPitch = a.trunk - out.lumbar;
    for (const s of SIDES) {
      if (a[`hip_${s}`] === undefined && a.hip === undefined) out[`hip_${s}`] = out.rootPitch + out[`knee_${s}`] - out[`ankle_${s}`];
    }
  }
  return out;
}

const _v = new THREE.Vector3();

/** Obroty kości z pełnego zestawu kątów (bez ustawiania pozycji korzenia). */
export function setRotations(rig, A) {
  const b = rig.bones;
  // korzeń: obrót w lewo, pochylenie w przód, przechylenie na lewy bok
  qy.setFromAxisAngle(Y, rad(A.rootYaw)); qx.setFromAxisAngle(X, rad(A.rootPitch)); qz.setFromAxisAngle(Z, rad(-A.rootRoll));
  b.pelvis.quaternion.copy(qy).multiply(qx).multiply(qz);
  setXZY(b.thorax.quaternion, rad(A.lumbar), rad(-A.lumbarSide), rad(A.lumbarRot));
  setXZY(b.head.quaternion, rad(A.neck), rad(-A.neckSide), rad(A.neckRot));
  for (const s of SIDES) {
    const m = s === 'l' ? 1 : -1; // lustrzane odbicie odwiedzenia i rotacji
    setXZY(b[`thigh${s}`].quaternion, rad(-A[`hip_${s}`]), rad(m * A[`hipAbd_${s}`]), rad(m * A[`hipRot_${s}`]));
    b[`shank${s}`].quaternion.setFromAxisAngle(X, rad(A[`knee_${s}`]));
    b[`foot${s}`].quaternion.setFromAxisAngle(X, rad(-A[`ankle_${s}`]));
    setXZY(b[`uarm${s}`].quaternion, rad(-A[`shoulder_${s}`]), rad(m * A[`shoulderAbd_${s}`]), rad(m * A[`shoulderRot_${s}`]));
    b[`farm${s}`].quaternion.setFromAxisAngle(X, rad(-A[`elbow_${s}`]));
    b[`rad${s}`].quaternion.setFromAxisAngle(rig.twist[s], rad(m * Math.min(Math.max(A[`pronation_${s}`], -10), 175)));
    b[`hand${s}`].quaternion.setFromAxisAngle(X, rad(-A[`wrist_${s}`]));
  }
}

/** Pozycja punktu podparcia w świecie (po updateMatrixWorld). */
export function contactWorld(rig, name, target = new THREE.Vector3()) {
  const c = rig.contacts[name];
  if (!c) throw new Error(`nieznany punkt podparcia "${name}"`);
  return target.copy(c.local).applyMatrix4(rig.bones[c.bone].matrixWorld);
}

/** Grupy punktów do „pin” (punkt, który nie przesuwa się w poziomie). */
const PIN = {
  feet: ['heell', 'heelr', 'balll', 'ballr'], footl: ['heell', 'balll'], footr: ['heelr', 'ballr'],
  toes: ['toel', 'toer'], heels: ['heell', 'heelr'], hands: ['handl', 'handr'], handl: ['handl'], handr: ['handr'],
  elbows: ['elbowl', 'elbowr'], shoulders: ['scapulal', 'scapular'],
  knees: ['kneel', 'kneer'], kneel: ['kneel'], kneer: ['kneer'],
  pelvis: ['sacrum', 'pelvisFront'], seat: ['ischiuml', 'ischiumr'],
};
export const PIN_NAMES = Object.keys(PIN);
export const SUPPORT_TYPES = ['floor', 'bench', 'hang'];

function pinPoint(rig, pin, target) {
  const names = PIN[pin];
  if (!names) throw new Error(`nieznany pin "${pin}"`);
  target.set(0, 0, 0);
  for (const n of names) target.add(contactWorld(rig, n, _v));
  return target.divideScalar(names.length);
}

/** Punkty ciała, które domyślnie leżą na ławce (typ „bench” bez listy points). */
const BENCH_POINTS = ['sacrum', 'scapulal', 'scapular', 'ischiuml', 'ischiumr', 'pelvisFront', 'chest', 'headBack'];
const pointsOf = (list) => list.flatMap((n) => PIN[n] || [n]);

/**
 * Stan podparcia ćwiczenia.
 *   support {type: 'floor'}                    ciało opada, aż pierwszy punkt dotknie swojego podłoża
 *   support {type: 'bench', height, points?}   skrót: podane punkty (domyślnie plecy, miednica, głowa) mają podłoże na wysokości ławki
 *   support {type: 'hang', height}             dłonie na stałej wysokości (drążek, poręcze)
 *   support.platforms [{points, height}]       dodatkowe podwyższenia: skrzynia pod stopą, ławka pod barkami
 * Punkty spoza podwyższeń mają podłoże na wysokości 0. pin: punkt nieruchomy w poziomie.
 * level [{adjust, a, b, offset?, range?}]: patrz solveLevel.
 */
export function createSupport(exercise) {
  const support = { type: 'floor', ...(exercise.support || {}) };
  if (!SUPPORT_TYPES.includes(support.type)) throw new Error(`nieznane podparcie "${support.type}"`);
  const platforms = (support.platforms || []).map((pl) => ({ ...pl }));
  if (support.type === 'bench') platforms.unshift({ points: support.points || BENCH_POINTS, height: support.height });
  const ground = {};
  for (const pl of platforms) { pl.points = pointsOf(pl.points); for (const n of pl.points) ground[n] = pl.height; }
  const level = (exercise.level || []).map((l) => ({ range: 45, offset: 0, ...l }));
  return { support, platforms, ground, pin: exercise.pin || (support.type === 'hang' ? 'hands' : 'feet'), pinXZ: null, level };
}

/** Wysokość punktu albo średnia wysokość grupy punktów. */
export const groupY = (rig, name) => (PIN[name] ? pinPoint(rig, name, _g).y : contactWorld(rig, name, _g).y);
const _g = new THREE.Vector3();

/**
 * „level”: dobiera poprawkę jednego kąta tak, żeby wysokość punktu a minus wysokość punktu b równała się
 * offset (domyślnie 0: ten sam poziom, np. dłonie i palce stóp w podporze, przednia stopa i palce tylnej
 * w wykroku; offset 0.45: plecy na ławce, stopy na podłodze).
 * Wysokości nie zależą od położenia korzenia, więc szukamy przy korzeniu w spoczynku.
 */
function solveLevel(rig, A, l) {
  const keys = LIMB_KEYS.includes(l.adjust) ? SIDES.map((s) => `${l.adjust}_${s}`) : [l.adjust];
  const base = keys.map((k) => A[k]);
  const f = (x) => {
    keys.forEach((k, i) => { A[k] = base[i] + x; });
    setRotations(rig, A);
    rig.root.updateMatrixWorld(true);
    return groupY(rig, l.a) - groupY(rig, l.b) - l.offset;
  };
  const f0 = f(0);
  if (Math.abs(f0) < 1e-4) return;
  // szukamy zmiany znaku po obu stronach zera, potem bisekcja
  let lo = null, hi = null;
  for (let step = 5; step <= l.range && lo === null; step += 5) {
    for (const x of [step, -step]) {
      const fx = f(x);
      if (fx * f0 <= 0) { lo = 0; hi = x; break; }
    }
  }
  if (lo === null) { // brak rozwiązania w zakresie: zostaje najlepsza z próbek
    let best = 0, bf = Math.abs(f0);
    for (let x = -l.range; x <= l.range; x += 2.5) { const v = Math.abs(f(x)); if (v < bf) { bf = v; best = x; } }
    f(best);
    return;
  }
  let flo = f(lo);
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2, fm = f(mid);
    if (Math.abs(fm) < 2e-4) return;
    if (fm * flo <= 0) hi = mid; else { lo = mid; flo = fm; }
  }
}

const _p = new THREE.Vector3();

/**
 * Ustawia pozę: obroty z kątów, potem pozycję korzenia z podparcia i pinu.
 * state z createSupport (zapamiętuje poziome położenie pinu z pierwszego wywołania).
 */
export function applyPose(rig, angles, state) {
  const A = angles.rootPitch !== undefined && angles.hip_l !== undefined ? angles : expandAngles(angles);
  const root = rig.root;
  root.position.copy(rig.restRoot);
  // kilka warunków wpływa na siebie nawzajem (np. pochylenie ciała i nadgarstek): dwa przebiegi
  for (let pass = 0; pass < (state.level.length > 1 ? 3 : 1); pass++) for (const l of state.level) solveLevel(rig, A, l);
  setRotations(rig, A);
  root.updateMatrixWorld(true);
  const { support } = state;
  let dy = -Infinity;
  if (support.type === 'hang') {
    dy = support.height - (contactWorld(rig, 'handl', _p).y + contactWorld(rig, 'handr', _v).y) / 2;
  } else {
    for (const n of Object.keys(rig.contacts)) dy = Math.max(dy, (state.ground[n] || 0) - contactWorld(rig, n, _p).y);
  }
  pinPoint(rig, state.pin, _p);
  // pin stoi tam, gdzie stanął w pierwszej ustawionej pozie
  if (!state.pinXZ) state.pinXZ = { x: _p.x, z: _p.z };
  root.position.x += state.pinXZ.x - _p.x;
  root.position.z += state.pinXZ.z - _p.z;
  root.position.y += dy + (A.rootLift || 0);
  root.updateMatrixWorld(true);
  return A;
}

/** Wysokości wszystkich punktów podparcia nad podłogą w bieżącej pozie. */
export function contactHeights(rig) {
  const out = {};
  for (const n of Object.keys(rig.contacts)) out[n] = contactWorld(rig, n, _p).y;
  return out;
}
