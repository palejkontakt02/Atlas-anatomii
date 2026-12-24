// Ćwiczenie jako dane: fazy, kąty w stawach i aktywność mięśni (% MVIC) w czasie cyklu t ∈ [0, 1].
// Klucze kątów, podparcie i pin opisuje pose.js.
import { ANGLE_KEYS, PIN_NAMES, SUPPORT_TYPES, expandAngles } from './pose.js';

export const CATEGORIES = ['nogi', 'posladki', 'plecy', 'klatka', 'barki', 'ramiona', 'brzuch', 'cale_cialo', 'mobilnosc'];
/** Sprzęt: pierwsze siedem typów ma bryły w scenie (props.js), pozostałe są tylko informacją. */
export const EQUIPMENT = ['barbell', 'bar', 'dumbbells', 'kettlebell', 'pullup_bar', 'parallel_bars', 'backrest', 'band', 'machine', 'cable', 'ball', 'wall'];
const REQUIRED = ['id', 'name', 'duration', 'phases', 'angles', 'muscles', 'sources'];

export function parseExercise(json) {
  for (const k of REQUIRED) if (json[k] === undefined) throw new Error(`ćwiczenie: brak pola "${k}"`);
  return {
    ...json,
    status: json.status || 'do_weryfikacji',
    muscles: json.muscles.map((m) => ({ ...m, sources: m.sources || [], estimate: m.curve ? !!m.estimate : true })),
    // (estimate przy krzywej zostaje, żeby walidator mógł zgłosić sprzeczność)
  };
}

const smooth = (u) => u * u * (3 - 2 * u);

/** Value of a keyframe list [[t, v], ...] at t (smoothstep between points, clamped at the ends). */
export function sampleCurve(points, t) {
  if (!points || !points.length) return 0;
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [t1, v1] = points[i];
    if (t <= t1) {
      const [t0, v0] = points[i - 1];
      return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0 || 1));
    }
  }
  return points[points.length - 1][1];
}

/** Values of the curves present in the exercise at t. */
export function sampleAngles(ex, t) {
  const out = {};
  for (const k of Object.keys(ex.angles)) out[k] = sampleCurve(ex.angles[k], t);
  return out;
}

/** Full angle set that drives the model (every limb joint per side, see pose.js expandAngles). */
export function poseAngles(ex, t) {
  return expandAngles(sampleAngles(ex, t));
}

/** Angles shown in the UI: [{key, value}] for ex.show (default: the limb/trunk curves the exercise defines). */
export function shownAngles(ex, A) {
  const keys = ex.show || Object.keys(ex.angles).filter((k) => !k.startsWith('root') && k !== 'neck').slice(0, 5);
  return keys.map((key) => {
    const [base, side] = key.split('_');
    const value = A[key] ?? (side ? A[`${base}_${side}`] : A[`${base}_l`] ?? A[base]) ?? 0;
    return { key, base, side: side || null, value };
  });
}

export function phaseAt(ex, t) {
  return ex.phases.find((p) => t >= p.from && t < p.to) || ex.phases[ex.phases.length - 1];
}

/** Stabilizers hold the trunk/joint (isometric) whenever the body moves; others follow the phase. */
function contractionOf(muscle, phase) {
  if (phase.contraction === 'none') return 'none';
  return muscle.role === 'stabilizer' ? 'isometric' : phase.contraction;
}

function describeMuscle(ex, m, t) {
  const phase = phaseAt(ex, t);
  return {
    entry: m, ids: m.ids, side: m.side || null, role: m.role, mvic: m.curve ? sampleCurve(m.curve, t) : null, estimate: m.estimate,
    contraction: contractionOf(m, phase), range: m.range ?? null, note: m.note, sources: m.sources,
  };
}

/** Entry for a structure; with side, an entry limited to the other side does not match. */
export function entryFor(ex, structureId, side = null) {
  return ex.muscles.find((x) => x.ids.includes(structureId) && (!x.side || !side || x.side === side)) || null;
}

export function activationAt(ex, structureId, t, side = null) {
  const m = entryFor(ex, structureId, side);
  return m ? describeMuscle(ex, m, t) : null;
}

const ROLE_ORDER = { main: 0, synergist: 1, stabilizer: 2, antagonist: 3 };
export function musclesNow(ex, t) {
  return ex.muscles.map((m) => describeMuscle(ex, m, t)).sort((a, b) => {
    if ((a.mvic === null) !== (b.mvic === null)) return a.mvic === null ? 1 : -1;
    if (a.mvic !== null) return b.mvic - a.mvic;
    return ROLE_ORDER[a.role] - ROLE_ORDER[b.role];
  });
}

const ROLES = ['main', 'synergist', 'stabilizer', 'antagonist'];
const CONTRACTIONS = ['none', 'eccentric', 'isometric', 'concentric'];
const increasing = (pts) => pts.every(([t], i) => t >= 0 && t <= 1 && (i === 0 || t > pts[i - 1][0]));

/** Problems with an exercise file, as readable messages (empty = valid). */
export function validateExercise(ex, structures) {
  const errors = [];
  for (const [joint, pts] of Object.entries(ex.angles)) {
    if (!ANGLE_KEYS.includes(joint)) errors.push(`angles.${joint}: nieznany klucz kąta`);
    else if (!increasing(pts)) errors.push(`angles.${joint}: czasy muszą rosnąć w zakresie 0–1`);
  }
  if (ex.angles.trunk && (ex.angles.rootPitch || ex.angles.hip)) errors.push('angles.trunk: skrót „trunk” wyklucza rootPitch i hip (bez strony)');
  for (const k of ex.show || []) if (!ANGLE_KEYS.includes(k)) errors.push(`show: nieznany klucz kąta "${k}"`);
  if (ex.category !== undefined && !CATEGORIES.includes(ex.category)) errors.push(`category: nieznana kategoria "${ex.category}"`);
  for (const e of ex.equipment || []) if (!EQUIPMENT.includes(e.type)) errors.push(`equipment: nieznany sprzęt "${e.type}"`);
  if (ex.support) {
    if (!SUPPORT_TYPES.includes(ex.support.type)) errors.push(`support: nieznany typ "${ex.support.type}"`);
    else if (ex.support.type !== 'floor' && !(ex.support.height > 0)) errors.push('support: ławka i zwis wymagają height > 0');
  }
  if (ex.pin !== undefined && !PIN_NAMES.includes(ex.pin)) errors.push(`pin: nieznany punkt "${ex.pin}"`);
  for (const p of ex.phases) if (!CONTRACTIONS.includes(p.contraction)) errors.push(`faza "${p.id}": nieznany typ skurczu "${p.contraction}"`);
  const ph = [...ex.phases].sort((a, b) => a.from - b.from);
  if (ph[0]?.from !== 0 || ph[ph.length - 1]?.to !== 1 || ph.some((p, i) => i > 0 && p.from !== ph[i - 1].to)) {
    errors.push('fazy muszą pokrywać 0–1 bez przerw');
  }
  const sourceIds = new Set(ex.sources.map((s) => s.id));
  const missingSources = new Set();
  const seen = new Set();
  const dup = new Set();
  for (const m of ex.muscles) {
    const name = m.ids[0];
    for (const id of m.ids) {
      if (!structures.has(id)) errors.push(`mięsień "${id}": brak w structures.csv`);
      // ten sam mięsień może mieć dwa wpisy tylko wtedy, gdy każdy dotyczy innej strony
      for (const key of m.side ? [`${id}|${m.side}`] : [`${id}|l`, `${id}|r`]) {
        if (seen.has(key)) dup.add(id);
        seen.add(key);
      }
    }
    if (m.side !== undefined && m.side !== 'l' && m.side !== 'r') errors.push(`mięsień "${name}": side musi być "l" albo "r"`);
    if (!ROLES.includes(m.role)) errors.push(`mięsień "${name}": nieznana rola "${m.role}"`);
    if (m.curve) {
      if (!increasing(m.curve)) errors.push(`mięsień "${name}": krzywa: czasy muszą rosnąć w zakresie 0–1`);
      if (m.curve.some(([, v]) => !(v >= 0 && v <= 100))) errors.push(`mięsień "${name}": wartości % MVIC muszą być w zakresie 0–100`);
      if (!m.sources.length) errors.push(`mięsień "${name}": liczby bez źródła`);
      if (m.estimate) errors.push(`mięsień "${name}": krzywa z liczbami nie może mieć estimate: true`);
    } else if (!m.estimate) errors.push(`mięsień "${name}": bez krzywej musi mieć estimate: true`);
    for (const s of m.sources) if (!sourceIds.has(s)) missingSources.add(s);
  }
  for (const id of dup) errors.push(`mięsień "${id}": występuje w kilku wpisach`);
  for (const s of missingSources) errors.push(`źródło "${s}" nie jest zdefiniowane`);
  return errors;
}
