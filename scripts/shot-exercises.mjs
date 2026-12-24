// Zrzuty ćwiczeń z prawdziwego widoku 3D (wolne bez karty graficznej: ok. 10 s na ujęcie).
//   npm run build && npx vite preview --port 4173 &
//   node scripts/shot-exercises.mjs <katalog> <id[@t1,t2]> [...]     np. pompka@0,0.5 wykrok
// Bez czasów: początek i środek ruchu. Zmienna VIEW=front|side|back wybiera kierunek kamery.
import { chromium } from 'playwright';

const [out, ...specs] = process.argv.slice(2);
const base = process.env.BASE || 'http://localhost:4173';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1000, height: 760 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || /shader/i.test(m.text())) errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
let first = true;
for (const spec of specs) {
  const [id, ts] = spec.split('@');
  const times = ts ? ts.split(',').map(Number) : [0, 0.5];
  if (first) {
    await page.goto(`${base}/?quality=${process.env.Q || 'high'}#cwiczenia/${id}`);
    await page.waitForFunction(() => window.__atlas.exercise && window.__atlas.exercise.stats().frames > 2, null, { timeout: 400000 });
    await page.addStyleTag({ content: '.ex-panel,.ex-bar,.ex-card,.credits,.topbar,header{visibility:hidden!important}' });
    first = false;
  } else {
    await page.evaluate((x) => { location.hash = `cwiczenia/${x}`; }, id);
    await page.waitForFunction((x) => window.__atlas.exercise.exerciseId() === x, id, { timeout: 60000 });
  }
  for (const t of times) {
    await page.evaluate(([tt, view]) => {
      const e = window.__atlas.exercise;
      e.seek(tt);
      if (view) {
        const c = e.cameraState(), [tx, ty, tz] = c.target;
        const d = Math.hypot(c.position[0] - tx, c.position[1] - ty, c.position[2] - tz);
        const dir = { front: [0, 0.15, 1], side: [1, 0.15, 0], back: [0, 0.15, -1], top: [0.2, 1, 0.3] }[view];
        const n = Math.hypot(...dir);
        e.setCamera([tx + (dir[0] / n) * d, ty + (dir[1] / n) * d, tz + (dir[2] / n) * d], c.target);
      }
    }, [t, process.env.VIEW || null]);
    await page.waitForTimeout(Number(process.env.WAIT || 7000));
    await page.locator('#ex-scene').screenshot({ path: `${out}/${id}-${String(t).replace('.', '_')}${process.env.VIEW ? `-${process.env.VIEW}` : ''}.png` });
  }
}
console.log(JSON.stringify({ errors: [...new Set(errors)] }));
await browser.close();
