// Automatyczny szkielet dla nieruchomego modelu Z-Anatomy: kości sztywno w odcinkach,
// mięśnie płynnie między odcinkami (wagi z odległości), reguły sprawdzone w próbie 2.
import * as THREE from 'three';

// farm = kość łokciowa (zgięcie łokcia), rad = kość promieniowa (obrót przedramienia), hand = ręka (nadgarstek)
export const SEGMENTS = ['footl', 'shankl', 'thighl', 'pelvis', 'thorax', 'head', 'uarml', 'farml', 'uarmr', 'farmr', 'thighr', 'shankr', 'footr', 'radl', 'handl', 'radr', 'handr'];
const IDX = Object.fromEntries(SEGMENTS.map((s, i) => [s, i]));

/** Muscles that attach to the humerus, so their vertices may follow the upper arm. */
export const SHOULDER_CROSSING = /(pector|latissimus|deltoid|teres_m|subscapularis|supraspinatus|infraspinatus|coracobrach|biceps_brachii|triceps|brachialis|brachioradialis|subacromial|subdeltoid|intertubercular|coracohumeral|glenohumeral|coraco_acromial)/;
/** Trunk muscles that insert on the humerus: only the part near the insertion follows the arm. */
export const TRUNK_TO_ARM = /(pector|latissimus|teres_m|subscapularis|supraspinatus|infraspinatus)/;
const LEG_X = 0.198; // |x| granica nogi (≤ 0,16 m) i przedramienia (≥ 0,20 m) w modelu
const ARM_MESH_X = 0.19;

// [regex, segment bez strony, warunek dodatkowy, czy bez strony (środek ciała)]
const RIGID = [
  [/^femur__/, 'thigh'],
  [/^(tibia|fibula|patella)__/, 'shank'],
  [/^(calcaneus|talus|navicular_bone|cuboid_bone|\w*cuneiform_bone|\w*metatarsal_bone|\w*_finger_of_foot|sesamoid_bones_of_foot)__/, 'foot'],
  [/^humerus__/, 'uarm'],
  [/^ulna__/, 'farm'],
  [/^radius__/, 'rad'],
  [/^(scaphoid_bone|lunate_bone|triquetrum_bone|pisiform_bone|trapezium_bone|trapezoid_bone|capitate_bone|hamate_bone|\w*metacarpal_bone|\w*_finger_of_hand|sesamoid_bones_of_hand)__/, 'hand'],
  [/^(hip_bone|sacrum|coccyx|vertebra_l[45])/, 'pelvis', true],
  [/^(occipital|parietal|frontal|temporal|sphenoid|ethmoid|nasal_bone|lacrimal|palatine|zygomatic|vomer|maxilla|mandible|inferior_nasal|\w*incisor|\w*canine|\w*premolar|\w*molar|malleus|incus|stapes|atlas_c1|axis_c2|\w*cells_of_ethmoid|sinus_of|arytenoid_cartilage|corniculate_cartilage|cricoid_cartilage|thyroid_cartilage|nasal_septal_cartilage|major_alar_cartilage|lateral_process_of_nasal)/, 'head', true],
];

/** Segment a bone mesh follows rigidly (default: thorax). */
export function rigidSegment(name, side) {
  for (const [re, seg, mid] of RIGID) {
    if (!re.test(name)) continue;
    if (mid) return seg;
    if (side) return seg + side;
  }
  return 'thorax';
}

const worldVerts = (m) => {
  const p = m.geometry.attributes.position, out = [];
  for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  return out;
};
const centroid = (vs) => vs.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(vs.length || 1);

/** Joint centres from the bone meshes (names as in structures.csv, with __l/__r). */
export function findJoints(boneMeshes) {
  const byName = (n) => boneMeshes.filter((m) => m.name === n);
  const verts = (n) => byName(n).flatMap(worldVerts);
  const J = {};
  for (const s of ['l', 'r']) {
    const f = verts(`femur__${s}`), fy = f.map((p) => p.y), fHi = Math.max(...fy), fLo = Math.min(...fy);
    const top = f.filter((p) => p.y > fHi - 0.05);
    const medX = top.map((p) => Math.abs(p.x)).sort((a, b) => a - b)[Math.floor(top.length / 3)];
    J[`hip${s}`] = centroid(top.filter((p) => Math.abs(p.x) <= medX));
    J[`knee${s}`] = centroid(f.filter((p) => p.y < fLo + 0.03)).add(new THREE.Vector3(0, -0.01, 0));
    J[`ankle${s}`] = centroid(verts(`talus__${s}`));
    const h = verts(`humerus__${s}`), hy = h.map((p) => p.y), hHi = Math.max(...hy), hLo = Math.min(...hy);
    J[`shoulder${s}`] = centroid(h.filter((p) => p.y > hHi - 0.04));
    J[`elbow${s}`] = centroid(h.filter((p) => p.y < hLo + 0.03));
    const r = verts(`radius__${s}`), rLo = Math.min(...r.map((p) => p.y));
    J[`wrist${s}`] = centroid(r.filter((p) => p.y < rLo + 0.02));
  }
  J.l2 = centroid(verts('vertebra_l2'));
  J.l4 = centroid(verts('vertebra_l4'));
  J.c7 = centroid(verts('vertebra_c7'));
  J.c1 = centroid(verts('atlas_c1'));
  return J;
}

/** Line segments used to weight soft tissue, in rest pose. */
export function segmentLines(J) {
  const hipMid = J.hipl.clone().add(J.hipr).multiplyScalar(0.5);
  const toe = (a) => a.clone().add(new THREE.Vector3(0, 0, 0.14)).setY(0.02);
  const hand = (s) => J[`wrist${s}`].clone().add(J[`wrist${s}`].clone().sub(J[`elbow${s}`]).multiplyScalar(0.7));
  return {
    pelvis: [hipMid, J.l4], thorax: [J.l2, J.c7], head: [J.c1, J.c1.clone().add(new THREE.Vector3(0, 0.16, 0.02))],
    thighl: [J.hipl, J.kneel], shankl: [J.kneel, J.anklel], footl: [J.anklel, toe(J.anklel)],
    thighr: [J.hipr, J.kneer], shankr: [J.kneer, J.ankler], footr: [J.ankler, toe(J.ankler)],
    uarml: [J.shoulderl, J.elbowl], farml: [J.elbowl, J.wristl], uarmr: [J.shoulderr, J.elbowr], farmr: [J.elbowr, J.wristr],
    handl: [J.wristl, hand('l')], handr: [J.wristr, hand('r')],
  };
}

const line3 = new THREE.Line3(), tmp = new THREE.Vector3();
const dist = (v, [a, b]) => { line3.set(a, b); line3.closestPointToPoint(v, true, tmp); return tmp.distanceTo(v); };

/**
 * Skin indices/weights (4 per vertex, indices into SEGMENTS) for one mesh in rest pose.
 * ctx: {name, side, isBone, lines, hipY}
 */
export function skinWeights(vertices, ctx) {
  const n = vertices.length, indices = new Uint16Array(n * 4), weights = new Float32Array(n * 4);
  if (ctx.isBone) {
    const seg = IDX[rigidSegment(ctx.name, ctx.side)];
    for (let i = 0; i < n; i++) { indices[i * 4] = seg; weights[i * 4] = 1; }
    return { indices, weights };
  }
  const reachesThigh = Math.min(...vertices.map((p) => p.y)) < ctx.hipY - 0.06;
  const armMesh = Math.abs(centroid(vertices.map((p) => p.clone())).x) > ARM_MESH_X;
  const crossesShoulder = SHOULDER_CROSSING.test(ctx.name);
  // Mięsień z tułowia na kość ramienną (najszerszy grzbietu, piersiowy, stożek rotatorów): za ramieniem idzie
  // tylko okolica przyczepu, reszta zostaje na klatce i mięsień rozciąga się między nimi.
  let insertion = null, reach = 0;
  if (!armMesh && TRUNK_TO_ARM.test(ctx.name)) {
    let best = Infinity, far = 0;
    for (const v of vertices) {
      const s = ctx.side || (v.x >= 0 ? 'l' : 'r');
      const [a, b] = ctx.lines[`uarm${s}`];
      const d = dist(v, [a, a.clone().lerp(b, 0.45)]);
      if (d < best) { best = d; insertion = v; }
    }
    for (const v of vertices) if ((v.x >= 0) === (insertion.x >= 0)) far = Math.max(far, v.distanceTo(insertion));
    reach = Math.min(Math.max(far * 0.45, 0.05), 0.13);
  }
  vertices.forEach((v, i) => {
    const s = ctx.side || (v.x >= 0 ? 'l' : 'r');
    const legOk = !armMesh && reachesThigh && Math.abs(v.x) < LEG_X;
    const armOk = armMesh || crossesShoulder;
    const cand = ['pelvis', 'thorax', 'head', `thigh${s}`, `shank${s}`, `foot${s}`, `uarm${s}`, `farm${s}`, `hand${s}`]
      .filter((k) => (/^(thigh|shank|foot)/.test(k) ? legOk : /arm|hand/.test(k) ? armOk : true))
      .map((k) => {
        let w = 1 / (dist(v, ctx.lines[k]) + 0.006) ** 4;
        if (insertion && /arm|hand/.test(k)) {
          const u = Math.min(v.distanceTo(insertion) / reach, 1);
          w *= (1 - u * u * (3 - 2 * u)) ** 2;
        }
        return { k, w };
      })
      .sort((a, b) => b.w - a.w)
      .slice(0, 3);
    const tot = cand.reduce((a, c) => a + c.w, 0);
    // obrót przedramienia narasta od łokcia do nadgarstka: część wagi przedramienia przechodzi na kość promieniową
    const fa = cand.find((c) => c.k === `farm${s}`);
    if (fa) {
      const [a, b] = ctx.lines[fa.k];
      line3.set(a, b);
      const u = line3.closestPointToPointParameter(v, true);
      const tw = u * u * (3 - 2 * u);
      cand.push({ k: `rad${s}`, w: fa.w * tw });
      fa.w *= 1 - tw;
    }
    cand.forEach((c, j) => { indices[i * 4 + j] = IDX[c.k]; weights[i * 4 + j] = c.w / tot; });
  });
  return { indices, weights };
}

export { worldVerts };
