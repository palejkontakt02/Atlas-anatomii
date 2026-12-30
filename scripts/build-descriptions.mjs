// Skleja części z data/descriptions/ (nerves_*.json, innervation_*.json) w data/descriptions.json
// i sprawdza je względem data/structures.csv. Uruchamiaj po każdej zmianie części: node scripts/build-descriptions.mjs
import fs from 'node:fs';
import { parseStructures } from '../src/structures.js';

const root = new URL('../data/', import.meta.url);
const structures = parseStructures(fs.readFileSync(new URL('structures.csv', root), 'utf8'));
const out = { nerves: {}, innervation: {} };
const errors = [];
for (const f of fs.readdirSync(new URL('descriptions/', root)).sort()) {
  const kind = f.startsWith('nerves_') ? 'nerves' : f.startsWith('innervation_') ? 'innervation' : null;
  if (!kind || !f.endsWith('.json')) continue;
  for (const [id, v] of Object.entries(JSON.parse(fs.readFileSync(new URL(`descriptions/${f}`, root), 'utf8')))) {
    const s = structures.get(id);
    if (!s) { errors.push(`${f}: nieznane id ${id}`); continue; }
    if (s.system !== (kind === 'nerves' ? 'nerves' : 'muscles')) errors.push(`${f}: ${id} należy do warstwy ${s.system}`);
    if (out[kind][id]) errors.push(`${f}: powtórzone id ${id}`);
    if (kind === 'nerves' && !v.opis) errors.push(`${f}: ${id} bez opisu`);
    if (kind === 'innervation' && !v.nieMiesien) {
      if (!v.nerw) errors.push(`${f}: ${id} bez nerwu`);
      for (const n of v.nerveIds || []) if (structures.get(n)?.system !== 'nerves') errors.push(`${f}: ${id} wskazuje nieistniejący nerw ${n}`);
    }
    out[kind][id] = v;
  }
}
const missing = [...structures.values()].filter((s) => s.system === 'nerves' && !out.nerves[s.id]).map((s) => s.id);
if (missing.length) errors.push(`brak opisu: ${missing.join(', ')}`);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
fs.writeFileSync(new URL('descriptions.json', root), JSON.stringify(out));
console.log(`descriptions.json: ${Object.keys(out.nerves).length} struktur nerwowych, ${Object.values(out.innervation).filter((v) => !v.nieMiesien).length} mięśni z unerwieniem`);
