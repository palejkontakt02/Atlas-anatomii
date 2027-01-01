import { test, expect } from '@playwright/test';

const errorsOf = (page) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
};

test('desktop: layers, search, names, isolate', async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto('/');
  await expect(page.getByTestId('footer')).toContainText('Z-Anatomy');
  await expect(page.getByTestId('footer')).toContainText('CC BY-SA 4.0');
  await expect(page.getByTestId('layer-bones')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await expect(page.getByTestId('layer-bones').locator('input')).toBeChecked();

  await page.getByTestId('search-input').fill('clavicula');
  await page.getByTestId('search-result').first().click();
  await expect(page.getByTestId('info-panel')).toBeVisible();
  await expect(page.getByTestId('info-la')).toContainText('Clavicula');
  await expect(page.getByTestId('info-en')).toContainText('Clavicle');

  await page.getByTestId('lang-la').click();
  await expect(page.getByTestId('info-main')).toContainText('Clavicula');
  await page.getByTestId('lang-pl').click();

  await page.getByTestId('btn-isolate').click();
  await page.getByTestId('btn-show-all').click();

  await page.getByTestId('layer-muscles').locator('input').check();
  await expect(page.getByTestId('layer-muscles')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });

  // wynik z niewczytanej warstwy: wyszukiwanie mięśnia po łacinie wczytuje i zaznacza
  await page.getByTestId('search-input').fill('gluteus medius');
  await page.getByTestId('search-input').press('Enter');
  await expect(page.getByTestId('info-en')).toContainText('Gluteus medius');
  // mięsień leży z tyłu: kamera ma patrzeć od tyłu (oś +Z = przód ciała)
  const cam = await page.evaluate(() => window.__atlas.viewer.cameraState());
  expect(cam.position[2]).toBeLessThan(cam.target[2]);
  await page.screenshot({ path: 'test-results/desktop.png' });
  expect(errors).toEqual([]);
});

test('canvas tap selects a bone and drag does not', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('layer-bones')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  const box = await page.locator('#scene').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height * 0.5; // miednica / kręgosłup na środku kadru
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId('info-panel')).toBeHidden();
  await page.mouse.click(cx + 80, cy);
  await page.mouse.click(cx, cy);
  await expect(page.getByTestId('info-panel')).toBeVisible();
});

test('phone: bottom sheet and no horizontal scroll', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByTestId('layer-bones')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByTestId('search-input').fill('clavicle');
  await page.getByTestId('search-result').first().click();
  const panel = page.getByTestId('info-panel');
  await expect(panel).toBeVisible();
  // panel wysuwa się animacją; czekamy, aż dojedzie do dolnej krawędzi
  await expect.poll(async () => { const b = await panel.boundingBox(); return Math.abs(b.y + b.height - 844); }, { timeout: 5000 }).toBeLessThan(4);
  // przyciski panelu nie mogą być przykryte stopką
  const covered = await page.evaluate(() => {
    const r = document.getElementById('btn-show-all').getBoundingClientRect();
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return el && (el.id || el.outerHTML.slice(0, 100));
  });
  expect(covered).toBe('btn-show-all');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: 'test-results/phone.png' });
  await ctx.close();
});

test('quality: ?quality=low is honoured and renders without shader errors', async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto('/?quality=low');
  await expect(page.getByTestId('layer-bones')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await page.getByTestId('layer-muscles').locator('input').check();
  await expect(page.getByTestId('layer-muscles')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => window.__atlas.viewer.stats().drawCalls), { timeout: 30_000 }).toBeGreaterThan(1000);
  expect(await page.evaluate(() => window.__atlas.viewer.stats().quality)).toBe('low');
  expect(errors).toEqual([]);
});

test('view controls: wheel zooms in close, right drag pans, arrows orbit, 0 returns, help panel lists them', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?quality=low');
  await expect(page.getByTestId('layer-bones')).toHaveAttribute('data-status', 'ready', { timeout: 180_000 });
  const cam = () => page.evaluate(() => window.__atlas.viewer.cameraState());
  const dist = (c) => Math.hypot(...c.position.map((v, i) => v - c.target[i]));
  const box = await page.locator('#scene').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const home = await cam();

  await page.mouse.move(cx, cy);
  for (let i = 0; i < 40; i++) await page.mouse.wheel(0, -240);
  await expect.poll(async () => dist(await cam()), { timeout: 60_000 }).toBeLessThan(dist(home) * 0.2);

  await page.keyboard.press('0');
  await expect.poll(async () => dist(await cam()), { timeout: 60_000 }).toBeCloseTo(dist(home), 2);

  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(cx + 120, cy - 90, { steps: 6 });
  await page.mouse.up({ button: 'right' });
  await expect.poll(async () => { const c = await cam(); return Math.abs(c.target[0] - home.target[0]) + Math.abs(c.target[1] - home.target[1]); }, { timeout: 60_000 }).toBeGreaterThan(0.05);

  await page.keyboard.press('0');
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown'); // do samego spodu: widok od dołu
  await expect.poll(async () => { const c = await cam(); return c.position[1] - c.target[1]; }, { timeout: 60_000 }).toBeLessThan(-dist(home) * 0.95);
  for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowRight'); // pół obrotu wokół osi pionowej
  await page.keyboard.press('0');
  await expect.poll(async () => (await cam()).position[2], { timeout: 60_000 }).toBeCloseTo(home.position[2], 2);

  await page.getByTestId('nav-help').click();
  await expect(page.getByTestId('nav-help-panel')).toContainText('Prawy przycisk');
  await page.getByTestId('nav-reset').click();
  await expect(page.getByTestId('nav-help-panel')).toBeHidden();
  expect(errors).toEqual([]);
});

test('double click sets the pivot on the clicked bone', async ({ page }) => {
  await page.goto('/?quality=low');
  await expect(page.getByTestId('layer-bones')).toHaveAttribute('data-status', 'ready', { timeout: 180_000 });
  const cam = () => page.evaluate(() => window.__atlas.viewer.cameraState());
  const box = await page.locator('#scene').boundingBox();
  const home = await cam();
  // czaszka: górna część kadru, na osi ciała
  const x = box.x + box.width / 2, y = box.y + box.height * 0.14;
  await page.mouse.dblclick(x, y);
  await expect.poll(async () => (await cam()).target[1] - home.target[1], { timeout: 60_000 }).toBeGreaterThan(0.3);
});

test('karta: unerwienie mięśnia, przejście do nerwu, opis nerwu, tło', async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto('/');
  await expect(page.getByTestId('layer-bones')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  await expect(page.locator('body')).toHaveAttribute('data-backdrop', 'paper');

  await page.getByTestId('search-input').fill('Część barkowa mięśnia naramiennego');
  await page.getByTestId('search-result').first().click();
  const desc = page.getByTestId('info-desc');
  await expect(desc).toBeVisible({ timeout: 60_000 });
  await expect(desc).toContainText('nerw pachowy');
  await expect(desc).toContainText('C5');

  await desc.locator('button[data-pick="axillary_nerve"]').click();
  await expect(page.getByTestId('info-main')).toContainText('Nerw pachowy', { timeout: 60_000 });
  await expect(desc).toContainText('Unerwia czuciowo');
  await expect(desc.locator('button[data-pick="teres_minor_muscle"]')).toBeVisible();

  await page.getByTestId('nav-help').click();
  await page.getByTestId('backdrop-toggle').click();
  await expect(page.locator('body')).toHaveAttribute('data-backdrop', 'dark');
  expect(errors).toEqual([]);
});

test('przytrzymanie i przeciągnięcie przesuwa obraz, przycisk trybu zamienia przeciąganie na przesuwanie', async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto('/');
  await expect(page.getByTestId('layer-bones')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  const box = await page.locator('#scene').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const state = () => page.evaluate(() => window.__atlas.viewer.cameraState());
  const offset = (s) => s.position.map((v, i) => v - s.target[i]);
  const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-3);

  // przytrzymanie w miejscu, potem ruch: środek obrotu się przesuwa, kierunek patrzenia zostaje
  const s0 = await state();
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.move(cx + 120, cy - 60, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  const s1 = await state();
  expect(close(offset(s0), offset(s1))).toBe(true);
  expect(Math.hypot(...s1.target.map((v, i) => v - s0.target[i]))).toBeGreaterThan(0.05);
  expect(s1.target[1]).toBeLessThan(s0.target[1]); // obraz w górę = cel kamery w dół
  await expect(page.getByTestId('info-panel')).toBeHidden(); // przytrzymanie nie zaznacza struktury

  // szybkie przeciągnięcie nadal obraca
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const s2 = await state();
  expect(close(offset(s1), offset(s2))).toBe(false);
  expect(Math.hypot(...s2.target.map((v, i) => v - s1.target[i]))).toBeLessThan(0.02);

  // tryb przesuwania: zwykłe przeciągnięcie przesuwa
  await page.getByTestId('drag-mode').click();
  await expect(page.getByTestId('drag-mode')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 100, cy, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const s3 = await state();
  expect(Math.hypot(...s3.target.map((v, i) => v - s2.target[i]))).toBeGreaterThan(0.05);
  expect(errors).toEqual([]);
});

test('narzędzia: wycinanie odsłania głębiej, zaznaczanie barwi, rysowanie zostawia kreskę, zapis daje PNG', async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto('/');
  await expect(page.getByTestId('layer-bones')).toHaveAttribute('data-status', 'ready', { timeout: 30_000 });
  const box = await page.locator('#scene').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height * 0.45;
  const stats = () => page.evaluate(() => window.__atlas.viewer.stats());

  await page.getByTestId('tool-cut').click();
  await expect(page.getByTestId('tools-hint')).toContainText('wyciąć');
  await page.mouse.click(cx, cy);
  await expect.poll(async () => (await stats()).hidden).toBeGreaterThan(0);
  await expect(page.getByTestId('info-panel')).toBeHidden();
  await page.mouse.click(cx, cy); // drugie kliknięcie wycina to, co było pod spodem
  const two = (await stats()).hidden;
  await page.getByTestId('tool-undo').click();
  expect((await stats()).hidden).toBeLessThan(two);
  await page.getByTestId('tool-clear').click();
  expect((await stats()).hidden).toBe(0);

  await page.getByTestId('tool-mark').click();
  await page.mouse.click(cx, cy);
  await expect.poll(async () => (await stats()).marked).toBeGreaterThan(0);
  await page.getByTestId('tool-clear').click();
  expect((await stats()).marked).toBe(0);

  await page.getByTestId('tool-draw').click();
  const before = await page.evaluate(() => window.__atlas.viewer.cameraState());
  await page.mouse.move(cx - 80, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy + 40, { steps: 8 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.__atlas.drawCount())).toBe(1);
  expect(await page.evaluate(() => window.__atlas.viewer.cameraState())).toEqual(before); // rysowanie nie rusza kamery
  const inked = await page.evaluate(() => { const c = document.getElementById('draw-layer'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; });
  expect(inked).toBeGreaterThan(100);

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('tool-save').click()]);
  expect(download.suggestedFilename()).toBe('fitowa-atlas.png');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(cx, cy);
  await expect(page.getByTestId('info-panel')).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('telefon: przesuwanie palcem', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('rączka: przeciągnięcie jednym palcem przesuwa cały model w poziomie i w pionie', async ({ page }) => {
    const errors = errorsOf(page);
    await page.goto('/');
    await expect(page.getByTestId('layer-bones')).toHaveAttribute('data-status', 'ready', { timeout: 30_000, });
    const state = () => page.evaluate(() => window.__atlas.viewer.cameraState());
    const offset = (s) => s.position.map((v, i) => v - s.target[i]);
    const swipe = async (x0, y0, x1, y1) => {
      const client = await page.context().newCDPSession(page);
      const pt = (x, y) => [{ x, y, id: 1 }];
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x0, y0) });
      for (let i = 1; i <= 8; i++) await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8) });
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(600);
    };
    await page.getByTestId('tool-pan').tap();
    await expect(page.getByTestId('tools-hint')).toContainText('przesunąć');
    const s0 = await state();
    await swipe(195, 420, 315, 420); // w prawo
    const s1 = await state();
    expect(Math.abs(s1.target[0] - s0.target[0])).toBeGreaterThan(0.1); // model pojechał w bok
    expect(Math.abs(s1.target[1] - s0.target[1])).toBeLessThan(0.02);
    offset(s0).forEach((v, i) => expect(offset(s1)[i]).toBeCloseTo(v, 3)); // bez obrotu
    await swipe(195, 420, 195, 520); // w dół
    const s2 = await state();
    expect(Math.abs(s2.target[1] - s1.target[1])).toBeGreaterThan(0.1);
    expect(errors).toEqual([]);
  });
});
