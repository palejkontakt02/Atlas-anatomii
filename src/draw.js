/**
 * Rysowanie odręczne na przezroczystej warstwie nad sceną. Kreski są w pikselach ekranu (CSS), więc zostają w miejscu,
 * gdy kamera się porusza; po zmianie rozmiaru okna skalują się razem z nim.
 */
export function createDrawLayer(canvas) {
  const ctx = canvas.getContext('2d');
  let strokes = []; // { color, width, points: [[x, y], ...] } we współrzędnych 0..1 względem warstwy
  let enabled = false, color = '#e5342a', current = null;

  function size() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    redraw();
  }
  function paint(c, s, w, h, scale) {
    if (!s.points.length) return;
    c.strokeStyle = s.color; c.fillStyle = s.color;
    c.lineWidth = s.width * scale; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    const [x0, y0] = s.points[0];
    if (s.points.length === 1) { c.arc(x0 * w, y0 * h, (s.width * scale) / 2, 0, Math.PI * 2); c.fill(); return; }
    c.moveTo(x0 * w, y0 * h);
    for (let i = 1; i < s.points.length; i++) c.lineTo(s.points[i][0] * w, s.points[i][1] * h);
    c.stroke();
  }
  function redraw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const scale = canvas.width / Math.max(1, canvas.clientWidth);
    for (const s of strokes) paint(ctx, s, canvas.width, canvas.height, scale);
  }
  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!enabled || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    current = { color, width: e.pointerType === 'touch' ? 4 : 3, points: [at(e)], id: e.pointerId };
    strokes.push(current);
    redraw();
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!current || e.pointerId !== current.id) return;
    current.points.push(at(e));
    redraw();
  });
  const end = (e) => { if (current && e.pointerId === current.id) current = null; };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  new ResizeObserver(size).observe(canvas);
  size();

  return {
    setEnabled(on) { enabled = on; canvas.style.pointerEvents = on ? 'auto' : 'none'; canvas.style.cursor = on ? 'crosshair' : ''; },
    setColor(c) { color = c; },
    undo() { strokes.pop(); redraw(); },
    clear() { strokes = []; redraw(); },
    count: () => strokes.length,
    /** Dorysowuje kreski na innym płótnie (zapis obrazu). */
    paintOn(c, w, h) { for (const s of strokes) paint(c, s, w, h, w / Math.max(1, canvas.clientWidth)); },
  };
}
