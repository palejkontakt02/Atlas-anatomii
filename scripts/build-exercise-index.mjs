// Lista ćwiczeń dla aplikacji: data/exercises/index.json (id, nazwy, kategoria) z plików ćwiczeń.
//   node scripts/build-exercise-index.mjs [--check]
import fs from 'node:fs';

const dir = 'data/exercises';
const list = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json').sort().map((f) => {
  const ex = JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
  if (`${ex.id}.json` !== f) throw new Error(`${f}: id "${ex.id}" nie zgadza się z nazwą pliku`);
  return { id: ex.id, name: ex.name, category: ex.category || 'cale_cialo', measured: ex.muscles.some((m) => m.curve) };
});
const text = `${JSON.stringify(list, null, 1)}\n`;
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(`${dir}/index.json`) ? fs.readFileSync(`${dir}/index.json`, 'utf8') : '';
  if (cur !== text) { console.error('BŁĄD: data/exercises/index.json jest nieaktualny (npm run exercises-index)'); process.exit(1); }
} else {
  fs.writeFileSync(`${dir}/index.json`, text);
  console.log(`index.json: ${list.length} ćwiczeń`);
}
