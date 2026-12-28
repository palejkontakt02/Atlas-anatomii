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
//   scapElev    uniesienie barku (wzruszenie), scapProtr wysunięcie barku w przód (ujemne = ściągnięcie łopatki);
//               dodają się do ruchu obręczy, który silnik sam wylicza z uniesienia ramienia
//   grip        zaciśnięcie palców: 0 = dłoń jak w spoczynku, 1 = pięść; bez klucza silnik dobiera chwyt do sprzętu
//   pronation   obrót przedramienia: 0 = dłoń w przód (pozycja anatomiczna, podchwyt), 90 = chwyt neutralny
//               (kciuk w przód), 170 = nachwyt. wrist: zgięcie dłoniowe nadgarstka (ujemne = wyprost)
// Klucze stawów kończyn bez końcówki dotyczą obu stron; z _l / _r jednej strony (ma pierwszeństwo).
import * as THREE from 'three';
import { SEGMENTS } from './rig.js';

const smooth = (u) => u * u * (3 - 2 * u);

export const ROOT_KEYS = ['rootPitch', 'rootRoll', 'rootYaw', 'rootLift'];
export const TRUNK_KEYS = ['lumbar', 'lumbarSide', 'lumbarRot', 'neck', 'neckSide', 'neckRot'];
export const LIMB_KEYS = ['hip', 'hipAbd', 'hipRot', 'knee', 'ankle', 'shoulder', 'shoulderAbd', 'shoulderRot', 'elbow', 'pronation', 'wrist', 'scapElev', 'scapProtr', 'grip'];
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
  const mid = (a, b) => a.clone().add(b).multiplyScalar(0.5);
  const pivot = {
    pelvis: hipMid, spl: mid(J.s1, J.l5), spu: mid(J.l4, J.l3), thorax: mid(J.l2, J.l1), neck: mid(J.c7, J.c7.clone().lerp(J.c3, -0.25)), head: mid(J.c3, J.c1),
    girdlel: J.scl, girdler: J.scr, scapl: J.acromionl, scapr: J.acromionr,
    thighl: J.hipl, shankl: J.kneel, footl: J.anklel, thighr: J.hipr, shankr: J.kneer, footr: J.ankler,
    uarml: J.shoulderl, farml: J.elbowl, uarmr: J.shoulderr, farmr: J.elbowr,
    radl: J.elbowl, handl: J.wristl, radr: J.elbowr, handr: J.wristr,
  };
  for (const s of SIDES) for (const f of [2, 3, 4, 5]) { pivot[`f${f}a${s}`] = J[`mcp${f}${s}`]; pivot[`f${f}b${s}`] = J[`pip${f}${s}`]; }
  const parent = {
    spl: 'pelvis', spu: 'spl', thorax: 'spu', neck: 'thorax', head: 'neck', girdlel: 'thorax', girdler: 'thorax', scapl: 'girdlel', scapr: 'girdler',
    uarml: 'scapl', farml: 'uarml', uarmr: 'scapr', farmr: 'uarmr',
    radl: 'farml', handl: 'radl', radr: 'farmr', handr: 'radr',
    thighl: 'pelvis', shankl: 'thighl', footl: 'shankl', thighr: 'pelvis', shankr: 'thighr', footr: 'shankr',
  };
  for (const s of SIDES) for (const f of [2, 3, 4, 5]) { parent[`f${f}a${s}`] = `hand${s}`; parent[`f${f}b${s}`] = `f${f}a${s}`; }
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
  // oś zginania palców: wzdłuż stawów śródręczno-paliczkowych, zwrócona w lewo (+X)
  const fingerAxis = {}, armDir = {};
  for (const s of SIDES) {
    fingerAxis[s] = J[`mcp2${s}`].clone().sub(J[`mcp5${s}`]).normalize();
    if (fingerAxis[s].x < 0) fingerAxis[s].negate();
    armDir[s] = J[`elbow${s}`].clone().sub(J[`shoulder${s}`]).normalize();
  }
  // noga do przypinania stopy: wektory udo i podudzie w spoczynku, wysokość stawu skokowego nad podeszwą
  const leg = {};
  for (const s of SIDES) {
    const hb = V(rest.contacts[`ball${s}`].p).sub(V(rest.contacts[`heel${s}`].p));
    leg[s] = { yaw0: Math.atan2(hb.x, hb.z), a: J[`knee${s}`].clone().sub(J[`hip${s}`]), b: J[`ankle${s}`].clone().sub(J[`knee${s}`]), ankleH: J[`ankle${s}`].y - rest.contacts[`heel${s}`].p[1] };
  }
  return { twist, fingerAxis, armDir, leg, pivot, bones, root, skeleton: new THREE.Skeleton(SEGMENTS.map((s) => bones[s])), contacts, restRoot: hipMid.clone(), J };
}

/**
 * Wartość listy klatek [[t, v], ...] w chwili t: krzywa sześcienna przez wszystkie punkty, bez przestrzeleń
 * (monotoniczna między klatkami) i bez zatrzymywania ruchu na każdej klatce; na końcach ruch wygasa.
 */
export function sampleCurve(points, t) {
  const n = points ? points.length : 0;
  if (!n) return 0;
  if (t <= points[0][0]) return points[0][1];
  if (t >= points[n - 1][0]) return points[n - 1][1];
  let i = 1;
  while (points[i][0] < t) i++;
  const slope = (j) => { const h = points[j + 1][0] - points[j][0]; return h > 0 ? (points[j + 1][1] - points[j][1]) / h : 0; };
  const tangent = (j) => {
    if (j === 0 || j === n - 1) return 0;
    const d0 = slope(j - 1), d1 = slope(j);
    if (d0 * d1 <= 0) return 0;
    const h0 = points[j][0] - points[j - 1][0], h1 = points[j + 1][0] - points[j][0];
    return (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
  };
  const [t0, v0] = points[i - 1], [t1, v1] = points[i], h = t1 - t0;
  if (h <= 0) return v1;
  const u = (t - t0) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * v0 + (u3 - 2 * u2 + u) * h * tangent(i - 1) + (-2 * u3 + 3 * u2) * v1 + (u3 - u2) * h * tangent(i);
}

const HELD = ['barbell', 'bar', 'dumbbells', 'kettlebell'];
const gripCache = new WeakMap();
/** Chwyt, gdy dane go nie podają: zaciśnięta dłoń na sprzęcie i na drążku, poza tym dłoń jak w spoczynku. */
export function autoGrip(ex) {
  if (gripCache.has(ex)) return gripCache.get(ex);
  const g = { l: 0, r: 0 };
  for (const e of ex.equipment || []) {
    if (!HELD.includes(e.type) || (e.at && e.at !== 'hands')) continue;
    for (const s of e.side ? [e.side] : SIDES) g[s] = 0.92;
  }
  if (ex.support && ex.support.type === 'hang') g.l = g.r = 0.92;
  gripCache.set(ex, g);
  return g;
}

/** Pełny zestaw kątów ćwiczenia w chwili t (wszystkie krzywe, skróty i domyślny chwyt). */
export function exerciseAngles(ex, t) {
  const raw = {};
  for (const k of Object.keys(ex.angles)) raw[k] = sampleCurve(ex.angles[k], t);
  const A = expandAngles(raw), g = autoGrip(ex);
  for (const s of SIDES) if (raw[`grip_${s}`] === undefined && raw.grip === undefined) A[`grip_${s}`] = g[s];
  return A;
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

const _v = new THREE.Vector3(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
// udział poziomów w zgięciu odcinka lędźwiowego: L4–S1, L2–L4, L1–L2 z przejściem piersiowo-lędźwiowym
// (dolne segmenty ruszają się nieco bardziej: Pearcy 1984, doi:10.1097/00007632-198404000-00013; Breen 2021, doi:10.3389/fbioe.2021.745837)
const SPINE_SHARE = [['spl', 0.36], ['spu', 0.4], ['thorax', 0.24]];
// oś rotacji łopatki w górę: prostopadła do płaszczyzny łopatki, obróconej ok. 40° do przodu (Ludewig 2009, tab. I)
const SCAP_AXIS = { l: new THREE.Vector3(-0.656, 0, 0.755), r: new THREE.Vector3(0.656, 0, 0.755) };
const _qs = new THREE.Quaternion();
// obojczyk: uniesienie do 12°; łopatka: 0,17° na 1° uniesienia ramienia, do 22°. Razem ok. 34° rotacji łopatki w górę
// (pomiar: ok. 37°). Większy własny obrót łopatki wysuwa jej dolny kąt poza obrys tułowia, bo model nie ma skóry ani ślizgu po żebrach.
const ELEV_K = 12, SCAP_K = 0.17, SCAP_MAX = 22;

/** Obroty kości z pełnego zestawu kątów (bez ustawiania pozycji korzenia). */
export function setRotations(rig, A) {
  const b = rig.bones;
  // korzeń: obrót w lewo, pochylenie w przód, przechylenie na lewy bok
  qy.setFromAxisAngle(Y, rad(A.rootYaw)); qx.setFromAxisAngle(X, rad(A.rootPitch)); qz.setFromAxisAngle(Z, rad(-A.rootRoll));
  b.pelvis.quaternion.copy(qy).multiply(qx).multiply(qz);
  // zgięcie tułowia rozkłada się na trzy poziomy odcinka lędźwiowego, szyi na dwa: łuk zamiast załamania
  for (const [seg, k] of SPINE_SHARE) setXZY(b[seg].quaternion, rad(A.lumbar * k), rad(-A.lumbarSide * k), rad(A.lumbarRot * k));
  for (const seg of ['neck', 'head']) setXZY(b[seg].quaternion, rad(A.neck * 0.5), rad(-A.neckSide * 0.5), rad(A.neckRot * 0.5));
  for (const s of SIDES) {
    const m = s === 'l' ? 1 : -1; // lustrzane odbicie odwiedzenia i rotacji
    setXZY(b[`thigh${s}`].quaternion, rad(-A[`hip_${s}`]), rad(m * A[`hipAbd_${s}`]), rad(m * A[`hipRot_${s}`]));
    b[`shank${s}`].quaternion.setFromAxisAngle(X, rad(A[`knee_${s}`]));
    b[`foot${s}`].quaternion.setFromAxisAngle(X, rad(-A[`ankle_${s}`]));
    // ramię względem klatki jak w danych; obręcz barkowa idzie za nim (rytm łopatkowo-ramienny) i przenosi staw
    const qT = setXZY(_qa, rad(-A[`shoulder_${s}`]), rad(m * A[`shoulderAbd_${s}`]), rad(m * A[`shoulderRot_${s}`]));
    _v.copy(rig.armDir[s]).applyQuaternion(qT);
    const up = Math.acos(THREE.MathUtils.clamp(-_v.y, -1, 1)); // 0 = ramię w dół, π = nad głową
    // Rytm łopatkowo-ramienny z pomiarów na kościach (Ludewig 2009, doi:10.2106/JBJS.G.01483; 2009 JSES, doi:10.1016/j.jse.2009.02.001):
    // obojczyk unosi się mało (ok. 6–15°) i cofa (ok. 16°), a łopatka obraca się w górę razem z ramieniem.
    const sm = smooth(THREE.MathUtils.clamp((up - 0.35) / 2.2, 0, 1));
    const elev = THREE.MathUtils.clamp(ELEV_K * sm + A[`scapElev_${s}`], -10, 35);
    const protr = THREE.MathUtils.clamp(10 * _v.z * Math.sin(up) - 14 * sm * (1 - 0.6 * Math.max(0, _v.z)) + A[`scapProtr_${s}`], -25, 30);
    const scapUp = THREE.MathUtils.clamp(SCAP_K * (THREE.MathUtils.radToDeg(up) - 20), 0, SCAP_MAX);
    qz.setFromAxisAngle(Z, rad(m * elev)); qy.setFromAxisAngle(Y, rad(-m * protr));
    b[`girdle${s}`].quaternion.copy(qz).multiply(qy);
    b[`scap${s}`].quaternion.setFromAxisAngle(SCAP_AXIS[s], rad(m * scapUp));
    _qs.copy(b[`girdle${s}`].quaternion).multiply(b[`scap${s}`].quaternion);
    b[`uarm${s}`].quaternion.copy(_qs).invert().multiply(qT);
    b[`farm${s}`].quaternion.setFromAxisAngle(X, rad(-A[`elbow_${s}`]));
    b[`rad${s}`].quaternion.setFromAxisAngle(rig.twist[s], rad(m * Math.min(Math.max(A[`pronation_${s}`], -10), 175)));
    b[`hand${s}`].quaternion.setFromAxisAngle(X, rad(-A[`wrist_${s}`]));
    const g = THREE.MathUtils.clamp(A[`grip_${s}`], 0, 1);
    _qa.setFromAxisAngle(rig.fingerAxis[s], rad(-72 * g)); _qb.setFromAxisAngle(rig.fingerAxis[s], rad(-88 * g));
    for (const f of [2, 3, 4, 5]) { b[`f${f}a${s}`].quaternion.copy(_qa); b[`f${f}b${s}`].quaternion.copy(_qb); }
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
  return { support, platforms, ground, pin: exercise.pin || (support.type === 'hang' ? 'hands' : 'feet'), pinXZ: null, level, exercise: exercise.angles ? exercise : null, plant: undefined };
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

const _p = new THREE.Vector3(), _h = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3();
const _qw = new THREE.Quaternion(), _qp = new THREE.Quaternion();
const footYaw = (rig, s) => {
  const h = contactWorld(rig, `heel${s}`, _h), b = contactWorld(rig, `ball${s}`, _t);
  return Math.atan2(b.x - h.x, b.z - h.z);
};

/**
 * Stopy, które przez cały cykl leżą płasko na podłożu i nie robią kroku, są „przypięte”: zostają dokładnie
 * tam, gdzie stały na początku ruchu, a kolano i biodro dopasowują się do nich (patrz plantFeet).
 * Bez tego przy szerokim rozstawie stopy ślizgały się po podłodze i stawały na krawędzi.
 */
function detectPlant(rig, state) {
  state.plant = {};
  const ex = state.exercise;
  if (!ex || state.support.type === 'hang' || ex.plant === false) return;
  const st = { ...state, pinXZ: null, plant: {} };
  const rec = { l: [], r: [] }, N = 16;
  const run = () => {
    for (const s of SIDES) rec[s].length = 0;
    for (let i = 0; i <= N; i++) {
      applyPose(rig, exerciseAngles(ex, i / N), st);
      for (const s of SIDES) {
        // stopa stoi: pięta i śródstopie na tym samym poziomie, tuż nad podłożem (przechył na krawędź jest dozwolony,
        // przypięcie go usuwa; wspięcie na palce i krok nie są)
        const hy = contactWorld(rig, `heel${s}`, _h).y - (st.ground[`heel${s}`] || 0), by = contactWorld(rig, `ball${s}`, _t).y - (st.ground[`ball${s}`] || 0);
        const lift = Math.abs(hy - by) < 0.04 ? Math.min(hy, by) : 1;
        const up = _d.set(0, 1, 0).applyQuaternion(rig.bones[`foot${s}`].getWorldQuaternion(_qw)).y; // podeszwa w dół
        rec[s].push({ lift: up > 0.6 ? lift : 1, p: rig.bones[`foot${s}`].getWorldPosition(new THREE.Vector3()), yaw: footYaw(rig, s) });
      }
    }
  };
  const flat = (s) => rec[s].every((r) => r.lift < 0.05 && Math.hypot(r.p.x - rec[s][0].p.x, r.p.z - rec[s][0].p.z) < 0.3);
  run();
  let sides = SIDES.filter(flat);
  // jedna stopa stoi, druga pracuje: nieruchoma w poziomie ma być ta, która stoi
  if (sides.length === 1 && st.pin === 'feet') { st.pin = state.pin = `foot${sides[0]}`; st.pinXZ = null; run(); sides = SIDES.filter(flat); }
  state.pinXZ = st.pinXZ;
  for (const s of sides) {
    const r = rec[s][0];
    state.plant[s] = { x: r.p.x, z: r.p.z, y: (st.ground[`heel${s}`] || 0) + rig.leg[s].ankleH, yaw: r.yaw - rig.leg[s].yaw0 };
  }
}

/** Odległość biodro–staw skokowy przy zgięciu kolana k (stopnie). */
function legReach(leg, k) {
  qx.setFromAxisAngle(X, rad(k));
  return _d.copy(leg.b).applyQuaternion(qx).add(leg.a).length();
}

/** Ustawia nogę tak, żeby staw skokowy był w punkcie T, a stopa miała obrót footQ (w świecie). Kierunek kolana zostaje z pozy. */
function solveLeg(rig, s, T, footQ) {
  const b = rig.bones, leg = rig.leg[s], thigh = b[`thigh${s}`], shank = b[`shank${s}`], foot = b[`foot${s}`];
  const H = thigh.getWorldPosition(_h), d = T.distanceTo(H);
  let lo = 0, hi = 165;
  if (legReach(leg, lo) <= d) hi = lo; else if (legReach(leg, hi) >= d) lo = hi;
  for (let i = 0; i < 20 && hi - lo > 0.02; i++) { const m = (lo + hi) / 2; if (legReach(leg, m) > d) lo = m; else hi = m; }
  shank.quaternion.setFromAxisAngle(X, rad((lo + hi) / 2));
  thigh.updateMatrixWorld(true);
  foot.getWorldPosition(_d).sub(H).normalize();
  _qw.setFromUnitVectors(_d, _p.copy(T).sub(H).normalize()).multiply(thigh.getWorldQuaternion(_qa));
  thigh.quaternion.copy(b.pelvis.getWorldQuaternion(_qp).invert()).multiply(_qw);
  thigh.updateMatrixWorld(true);
  foot.quaternion.copy(shank.getWorldQuaternion(_qp).invert()).multiply(footQ);
  thigh.updateMatrixWorld(true);
}

const _keep = { l: { p: new THREE.Vector3(), q: new THREE.Quaternion(), on: false }, r: { p: new THREE.Vector3(), q: new THREE.Quaternion(), on: false } };
const _fq = new THREE.Quaternion(), _T = new THREE.Vector3();

function plantFeet(rig, state) {
  const sides = SIDES.filter((s) => state.plant[s]);
  if (!sides.length) return;
  const root = rig.root, b = rig.bones;
  // stopa, która nie jest przypięta, ale w tej klatce stoi na podłożu, zostaje na nim, gdy biodra się obniżą
  for (const s of SIDES) {
    const k = _keep[s];
    k.on = !state.plant[s] && Math.min(...['heel', 'ball', 'toe'].map((n) => contactWorld(rig, `${n}${s}`, _d).y - (state.ground[`${n}${s}`] || 0))) < 0.012;
    if (k.on) { b[`foot${s}`].getWorldPosition(k.p); b[`foot${s}`].getWorldQuaternion(k.q); }
  }
  // biodra tak nisko, żeby wyprostowana noga sięgała przypiętej stopy
  let drop = 0;
  for (const s of sides) {
    const P = state.plant[s], H = b[`thigh${s}`].getWorldPosition(_h), max = legReach(rig.leg[s], 0) - 0.002;
    const hd = Math.hypot(P.x - H.x, P.z - H.z);
    if (hd < max) drop = Math.max(drop, H.y - P.y - Math.sqrt(max * max - hd * hd));
  }
  if (drop > 0) {
    // ciało oparte jeszcze o coś poza stopami (ławka, dłonie, kolana) nie może opaść: noga sięga tylko tak daleko, jak może
    for (const n of Object.keys(rig.contacts)) {
      if (!/^(heel|ball|toe)/.test(n) && contactWorld(rig, n, _d).y - (state.ground[n] || 0) < 0.01) { drop = 0; break; }
    }
  }
  if (drop > 0) { root.position.y -= drop; root.updateMatrixWorld(true); }
  for (const s of sides) {
    const P = state.plant[s];
    solveLeg(rig, s, _T.set(P.x, P.y, P.z), _fq.setFromAxisAngle(Y, P.yaw));
  }
  if (drop > 0) for (const s of SIDES) if (_keep[s].on) solveLeg(rig, s, _keep[s].p, _keep[s].q);
}

/**
 * Ustawia pozę: obroty z kątów, potem pozycję korzenia z podparcia i pinu.
 * state z createSupport (zapamiętuje poziome położenie pinu z pierwszego wywołania).
 */
export function applyPose(rig, angles, state) {
  if (state.plant === undefined) detectPlant(rig, state);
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
  plantFeet(rig, state);
  return A;
}

/** Wysokości wszystkich punktów podparcia nad podłogą w bieżącej pozie. */
export function contactHeights(rig) {
  const out = {};
  for (const n of Object.keys(rig.contacts)) out[n] = contactWorld(rig, n, _p).y;
  return out;
}
