import * as THREE from 'three';

/**
 * Wspólne sterowanie kamerą dla atlasu i ćwiczeń.
 * Mysz: lewy przycisk obraca, prawy albo środkowy (albo Shift + lewy) przesuwa, kółko przybliża w miejsce kursora,
 * dwuklik ustawia środek obrotu na klikniętej strukturze.
 * Klawiatura (gdy kursor jest nad sceną albo scena ma fokus): strzałki obracają, Shift + strzałki przesuwają,
 * + i − przybliżają, 0 albo Home wraca do widoku wyjściowego.
 * Dotyk: jeden palec obraca, dwa palce przesuwają i przybliżają.
 * Przytrzymanie: lewy przycisk albo palec przytrzymany w miejscu przez chwilę zamienia to przeciągnięcie w przesuwanie.
 * Tryb przeciągania (setDragMode): 'pan' zamienia role, lewy przycisk i jeden palec przesuwają, prawy i dwa palce obracają.
 */
export function tuneControls(controls, camera, canvas, { raycastAt, onChange = () => {}, home = null, active = () => true } = {}) {
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = true; // przesuwanie w płaszczyźnie ekranu: w górę, w dół i na boki przy każdym ustawieniu kamery
  controls.zoomToCursor = true;
  controls.minDistance = 0.04; // pojedyncza kość nadgarstka na cały ekran
  controls.maxDistance = 14;
  controls.minPolarAngle = 0; // pełny zakres: widok z góry i od spodu
  controls.maxPolarAngle = Math.PI;
  controls.minAzimuthAngle = -Infinity;
  controls.maxAzimuthAngle = Infinity;
  controls.rotateSpeed = 0.9;
  controls.panSpeed = 1.1;
  controls.zoomSpeed = 1.3;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;

  const off = new THREE.Vector3(), sph = new THREE.Spherical(), right = new THREE.Vector3(), up = new THREE.Vector3(), d = new THREE.Vector3();
  let homeState = home;
  const saveHome = () => { homeState = { position: camera.position.clone(), target: controls.target.clone() }; };
  const done = () => { controls.update(); onChange(); };

  function rotate(dAz, dPol) {
    off.copy(camera.position).sub(controls.target);
    sph.setFromVector3(off);
    sph.theta += dAz;
    sph.phi = THREE.MathUtils.clamp(sph.phi + dPol, 0.001, Math.PI - 0.001);
    camera.position.copy(controls.target).add(off.setFromSpherical(sph));
    camera.lookAt(controls.target);
    done();
  }
  function pan(dx, dy) {
    const dist = camera.position.distanceTo(controls.target);
    right.setFromMatrixColumn(camera.matrix, 0); up.setFromMatrixColumn(camera.matrix, 1);
    d.copy(right).multiplyScalar(dx * dist).addScaledVector(up, dy * dist);
    camera.position.add(d); controls.target.add(d);
    done();
  }
  function zoom(f) {
    off.copy(camera.position).sub(controls.target);
    const len = THREE.MathUtils.clamp(off.length() * f, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(off.setLength(len));
    done();
  }
  function reset() {
    if (!homeState) return;
    camera.position.copy(homeState.position); controls.target.copy(homeState.target);
    done();
  }
  /** Środek obrotu na punkcie w świecie; kamera przesuwa się o tyle samo, więc obraz nie skacze w głąb. */
  function focus(point) {
    d.copy(point).sub(controls.target);
    camera.position.add(d); controls.target.copy(point);
    done();
  }

  let hover = false;
  canvas.addEventListener('pointerenter', () => { hover = true; });
  canvas.addEventListener('pointerleave', () => { hover = false; });
  const typing = (el) => el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || typing(document.activeElement)) return;
    if (!hover && document.activeElement !== canvas) return;
    if (!active()) return; // druga zakładka
    const step = 0.09, turn = Math.PI / 24;
    const k = e.key;
    if (k === 'ArrowLeft') e.shiftKey ? pan(step, 0) : rotate(-turn, 0);
    else if (k === 'ArrowRight') e.shiftKey ? pan(-step, 0) : rotate(turn, 0);
    else if (k === 'ArrowUp') e.shiftKey ? pan(0, -step) : rotate(0, -turn);
    else if (k === 'ArrowDown') e.shiftKey ? pan(0, step) : rotate(0, turn);
    else if (k === '+' || k === '=') zoom(0.85);
    else if (k === '-' || k === '_') zoom(1 / 0.85);
    else if (k === '0' || k === 'Home') reset();
    else return;
    e.preventDefault();
  }
  window.addEventListener('keydown', onKey);

  // ---- tryb przeciągania ----
  let dragMode = 'rotate';
  function setDragMode(mode) {
    dragMode = mode === 'pan' ? 'pan' : 'rotate';
    const pan = dragMode === 'pan';
    controls.mouseButtons = { LEFT: pan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: pan ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN };
    controls.touches = { ONE: pan ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE, TWO: pan ? THREE.TOUCH.DOLLY_ROTATE : THREE.TOUCH.DOLLY_PAN };
    canvas.style.cursor = pan ? 'grab' : '';
  }

  // ---- przytrzymanie w miejscu: to przeciągnięcie przesuwa obraz ----
  const HOLD_MS = 320, HOLD_SLOP = 7;
  let hold = null; // { id, x, y, timer, panning }
  const pointers = new Set();
  /** Przesunięcie o piksele ekranu: punkt pod palcem zostaje pod palcem (na głębokości środka obrotu). */
  function panPixels(dxPx, dyPx) {
    const dist = camera.position.distanceTo(controls.target);
    const perPx = (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / Math.max(1, canvas.clientHeight);
    right.setFromMatrixColumn(camera.matrix, 0); up.setFromMatrixColumn(camera.matrix, 1);
    d.copy(right).multiplyScalar(-dxPx * perPx).addScaledVector(up, dyPx * perPx);
    camera.position.add(d); controls.target.add(d);
    done();
  }
  function endHold() {
    if (!hold) return;
    clearTimeout(hold.timer);
    if (hold.panning) {
      controls.enabled = true;
      canvas.style.cursor = dragMode === 'pan' ? 'grab' : '';
      delete canvas.dataset.holdPan;
    }
    hold = null;
  }
  canvas.addEventListener('pointerdown', (e) => {
    pointers.add(e.pointerId);
    endHold();
    if (pointers.size !== 1 || e.button !== 0 || e.shiftKey || e.ctrlKey || e.metaKey || dragMode === 'pan') return;
    hold = { id: e.pointerId, x: e.clientX, y: e.clientY, panning: false };
    hold.timer = setTimeout(() => {
      if (!hold) return;
      hold.panning = true;
      controls.enabled = false; // to przeciągnięcie obsługujemy sami
      canvas.style.cursor = 'grabbing';
      canvas.dataset.holdPan = '1';
      navigator.vibrate?.(12);
    }, HOLD_MS);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!hold || e.pointerId !== hold.id) return;
    if (hold.panning) {
      panPixels(e.clientX - hold.x, e.clientY - hold.y);
      hold.x = e.clientX; hold.y = e.clientY;
      e.preventDefault();
    } else if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_SLOP) endHold(); // zwykłe przeciągnięcie: obrót
  });
  const release = (e) => { pointers.delete(e.pointerId); if (hold && e.pointerId === hold.id) endHold(); };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('lostpointercapture', release);

  if (raycastAt) {
    // dwuklik albo dwa stuknięcia: liczone z pointerów, bo dblclick nie wszędzie działa na dotyku
    let start = null, lastTap = null;
    canvas.addEventListener('pointerdown', (e) => { start = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
    canvas.addEventListener('pointerup', (e) => {
      if (!start || !e.isPrimary) return;
      const now = performance.now(), tap = now - start.t < 350 && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 10;
      start = null;
      if (!tap) { lastTap = null; return; }
      if (lastTap && now - lastTap.t < 450 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
        lastTap = null;
        const hit = raycastAt(e.clientX, e.clientY);
        if (hit) focus(hit.point);
      } else lastTap = { x: e.clientX, y: e.clientY, t: now };
    });
  }
  return { rotate, pan, zoom, reset, focus, saveHome, setDragMode, dragMode: () => dragMode, dispose: () => window.removeEventListener('keydown', onKey) };
}
