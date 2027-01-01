import { createDrawLayer } from './draw.js';
import { DEFAULT_ON, UI } from './config.js';
import { latestOnly } from './latest.js';
import { LayerManager } from './layers.js';
import { searchStructures } from './search.js';
import { parseStructures } from './structures.js';
import { createUI } from './ui.js';
import { createViewer } from './viewer.js';
import { parseExercise } from './exercise/exercise-data.js';
import { createExerciseUI } from './exercise/exercise-ui.js';
import { createExerciseView } from './exercise/exercise-view.js';

const LANG_KEY = 'atlas.lang';
const readLang = () => {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return ['pl', 'en', 'la'].includes(v) ? v : 'pl';
  } catch {
    return 'pl';
  }
};
const saveLang = (v) => {
  try {
    localStorage.setItem(LANG_KEY, v);
  } catch {
    /* prywatne okno: język tylko na tę wizytę */
  }
};

let structures = new Map();

const viewer = createViewer(document.getElementById('scene'), {
  onSelect(sel) {
    if (!sel) return ui.hideInfo();
    ui.showInfo(structures.get(sel.id) || null, sel.side, sel.fallbackEn);
  },
});

const layers = new LayerManager((system) => viewer.loadLayer(system), (system, state) => ui.renderLayerState(system, state));

// Wybór z wyszukiwarki: liczy się tylko ostatni, nawet jeśli wcześniejszy czekał dłużej na warstwę.
const pick = latestOnly(
  async (s) => {
    try {
      await layers.ensureLoaded(s.system);
      return true;
    } catch {
      return false; // stan błędu widać przy warstwie
    }
  },
  (loaded, s) => {
    if (!loaded) return;
    const sel = viewer.select(s.id);
    ui.showInfo(s, null, sel?.fallbackEn || s.en);
  },
);

const ui = createUI({
  onLayerToggle: (system, on) => layers.setVisible(system, on).then(() => viewer.requestRender()),
  onRetry: (system) => layers.retry(system),
  onMembranes: (on) => viewer.setTissueVisible(on),
  onSearch: (q) => searchStructures(structures.values(), q),
  onPick: (s) => pick(s),
  onLookup: (id) => structures.get(id) || null,
  onLang(lang) {
    saveLang(lang);
    ui.setLang(lang);
    exUI?.setLang(lang);
    renderNavHelp();
  },
  onHide() {
    viewer.hideSelected();
    ui.hideInfo();
  },
  onIsolate: () => viewer.isolateSelected(),
  onShowAll: () => viewer.showAll(),
  onClose() {
    viewer.clearSelection();
    ui.hideInfo();
  },
});

ui.setLang(readLang());

fetch('data/structures.csv')
  .then((r) => {
    if (!r.ok) throw new Error(`structures.csv: ${r.status}`);
    return r.text();
  })
  .then((text) => {
    structures = parseStructures(text);
  })
  .catch((e) => console.warn('Brak nazw struktur:', e.message));

// Opisy układu nerwowego i unerwienie mięśni: karta działa także bez nich.
fetch('data/descriptions.json')
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`descriptions.json: ${r.status}`))))
  .then((d) => ui.setDescriptions(d))
  .catch((e) => console.warn('Brak opisów struktur:', e.message));

window.__atlas = { viewer, layers, exerciseLoads: 0, drawCount: () => drawLayer.count() }; // do testów e2e i debugowania w konsoli

// ---- zakładka „Ćwiczenia” ----
let exUI = null;
let exView = null;
let backdrop = 'paper'; // domyślnie jasna plansza atlasu; ciemne studio do wyboru w panelu sterowania
try {
  const q = new URLSearchParams(location.search).get('tlo'), saved = localStorage.getItem('atlas-backdrop');
  if (q === 'ciemne' || (q !== 'jasne' && saved === 'dark')) backdrop = 'dark';
} catch { /* brak dostępu do pamięci */ }
let exLoading = null;
let exWasPlaying = true;
let exPlaying = true;

const exCache = new Map();
async function loadExercise(id) {
  if (!exCache.has(id)) {
    const res = await fetch(`data/exercises/${id}.json`);
    if (!res.ok) throw new Error(`${id}.json: ${res.status}`);
    exCache.set(id, parseExercise(await res.json()));
  }
  return exCache.get(id);
}
const DEFAULT_EXERCISE = 'przysiad';
const exerciseFromHash = () => decodeURIComponent(location.hash.split('/')[1] || '') || DEFAULT_EXERCISE;
const exFail = (e) => {
  console.warn('Ćwiczenie:', e.message);
  const status = document.getElementById('ex-status');
  status.dataset.ready = 'false';
  status.textContent = UI[ui.getLang() === 'en' ? 'en' : 'pl'].exError;
};

async function showExercise(id) {
  if (!exView || exView.exerciseId() === id) return;
  try {
    const exercise = await loadExercise(id);
    exUI.setExercise(exercise);
    exView.setExercise(exercise);
    exView.play();
  } catch (e) { exFail(e); }
}

function ensureExercise() {
  if (exLoading) return exLoading;
  window.__atlas.exerciseLoads++;
  exLoading = (async () => {
    const exercise = await loadExercise(exerciseFromHash()).catch((e) => {
      if (exerciseFromHash() === DEFAULT_EXERCISE) throw e;
      return loadExercise(DEFAULT_EXERCISE); // nieznane ćwiczenie w adresie: pokazujemy domyślne
    });
    exUI = createExerciseUI({
      exercise,
      structures: { get: (id) => structures.get(id) },
      handlers: {
        onToggle: () => exView.toggle(),
        onSeek: (t01) => exView.seek(t01),
        onSpeed: (sp) => exView.setSpeed(sp),
        onColorMode: (mode) => exView.setColorMode(mode),
        onPickMuscle: (id, side) => exView.select(id, side),
        onPickExercise: (id) => { location.hash = `cwiczenia/${encodeURIComponent(id)}`; },
      },
    });
    exUI.setLang(ui.getLang());
    fetch('data/exercises/index.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`index.json: ${r.status}`))))
      .then((list) => exUI.setIndex(list))
      .catch((e) => console.warn('Lista ćwiczeń:', e.message));
    exView = createExerciseView(document.getElementById('ex-scene'), {
      exercise,
      onFrame: (f) => { exPlaying = f.playing; if (f.exercise.id === exView.exerciseId()) exUI.render(f); },
      onSelect: (sel) => (sel ? exUI.showCard(sel.id, sel.side, sel.fallbackEn) : exUI.hideCard()),
    });
    exView.setBackdrop(backdrop);
    exView.setDragMode(dragMode);
    window.__atlas.exercise = exView;
    // użytkownik mógł wyjść z zakładki, zanim widok powstał: nie animujemy w tle
    if (document.body.dataset.mode !== 'exercise') { exWasPlaying = true; exView.pause(); }
    await exView.ready;
    exUI.setReady(true);
  })().catch((e) => {
    exFail(e);
    if (!exView) exLoading = null; // plik ćwiczenia nie doszedł: spróbujemy przy następnym wejściu
  });
  return exLoading;
}

function setMode(mode) {
  const exercise = mode === 'exercise';
  document.body.dataset.mode = mode;
  document.getElementById('exercise').hidden = !exercise;
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  if (exercise) {
    ensureExercise();
    if (exView && exWasPlaying) exView.play();
  } else if (exView) {
    exWasPlaying = exPlaying; // nie liczymy klatek w tle
    exView.pause();
  }
}
const modeFromHash = () => (location.hash.startsWith('#cwiczenia') ? 'exercise' : 'atlas');
for (const b of document.querySelectorAll('.tabs button')) {
  b.addEventListener('click', () => {
    if (b.dataset.mode === 'exercise') location.hash = 'cwiczenia';
    else history.replaceState(null, '', location.pathname + location.search);
    setMode(b.dataset.mode);
  });
}
addEventListener('hashchange', () => {
  setMode(modeFromHash());
  if (modeFromHash() === 'exercise') showExercise(exerciseFromHash());
});
setMode(modeFromHash());

for (const system of DEFAULT_ON) layers.setVisible(system, true);

// ---- tło sceny: ciemne studio albo jasna plansza atlasu ----
// ---- narzędzia: wskazywanie, wycinanie, zaznaczanie kolorem, rysowanie, zapis obrazu ----
const TOOL_COLORS = ['#e5342a', '#1f6fe0', '#1f9d55', '#f2c200', '#111111'];
const drawLayer = createDrawLayer(document.getElementById('draw-layer'));
let tool = 'select', toolColor = TOOL_COLORS[0];
const toolStr = () => UI[ui.getLang() === 'en' ? 'en' : 'pl'];
function applyTools() {
  const str = toolStr();
  document.getElementById('tools').setAttribute('aria-label', str.tools);
  const names = { select: str.toolSelect, pan: str.toolPan, cut: str.toolCut, mark: str.toolMark, draw: str.toolDraw };
  for (const b of document.querySelectorAll('#tools [data-tool]')) {
    b.title = names[b.dataset.tool]; b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
  }
  const save = document.getElementById('tool-save');
  save.title = str.toolSave; save.setAttribute('aria-label', str.toolSave);
  document.getElementById('tools-sub').hidden = tool === 'select';
  document.getElementById('tools-hint').textContent = { pan: str.toolPanHint, cut: str.toolCutHint, mark: str.toolMarkHint, draw: str.toolDrawHint }[tool] || '';
  const colors = document.getElementById('tools-colors');
  colors.hidden = tool === 'cut' || tool === 'pan';
  document.querySelector('.tools-actions').hidden = tool === 'pan';
  colors.setAttribute('aria-label', str.toolColor);
  colors.replaceChildren(...TOOL_COLORS.map((c) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'swatch'; b.style.background = c; b.dataset.color = c;
    b.setAttribute('aria-label', `${str.toolColor} ${c}`); b.setAttribute('aria-pressed', String(c === toolColor));
    return b;
  }));
  document.getElementById('tool-undo').textContent = str.toolUndo;
  document.getElementById('tool-clear').textContent = { cut: str.toolRestore, mark: str.toolClearMarks, draw: str.toolClearDraw }[tool] || '';
  document.body.dataset.tool = tool;
}
function setTool(next) {
  tool = next;
  viewer.setTool(tool === 'cut' || tool === 'mark' ? tool : 'select');
  dragMode = tool === 'pan' ? 'pan' : 'rotate';
  applyDragMode();
  drawLayer.setEnabled(tool === 'draw');
  if (tool !== 'select') { viewer.clearSelection(); ui.hideInfo(); }
  applyTools();
}
document.getElementById('tools').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.tool) setTool(b.dataset.tool === tool && tool !== 'select' ? 'select' : b.dataset.tool);
  else if (b.dataset.color) { toolColor = b.dataset.color; viewer.setMarkColor(toolColor); drawLayer.setColor(toolColor); applyTools(); }
  else if (b.id === 'tool-undo') ({ cut: viewer.undoCut, mark: viewer.undoMark, draw: drawLayer.undo })[tool]?.();
  else if (b.id === 'tool-clear') ({ cut: viewer.restoreCuts, mark: viewer.clearMarks, draw: drawLayer.clear })[tool]?.();
  else if (b.id === 'tool-save') saveImage();
});
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tool !== 'select') setTool('select'); });
/** Obraz na całą stronę, do zapisania z menu przeglądarki (tam, gdzie pobieranie plików jest zablokowane). */
function showImage(url) {
  const str = toolStr();
  const box = document.createElement('div');
  box.className = 'shot'; box.dataset.testid = 'shot';
  const img = new Image(); img.src = url; img.alt = str.toolSave;
  const note = document.createElement('p'); note.textContent = str.toolSaveNote;
  const close = document.createElement('button'); close.type = 'button'; close.textContent = str.toolClose;
  close.addEventListener('click', () => { box.remove(); URL.revokeObjectURL(url); });
  box.append(img, note, close);
  document.body.append(box);
  close.focus();
}
/** Obraz sceny razem z rysunkiem jako plik PNG. */
function saveImage() {
  const shot = viewer.snapshot();
  drawLayer.paintOn(shot.getContext('2d'), shot.width, shot.height);
  shot.toBlob((blob) => {
    if (!blob) return;
    let framed = false;
    try { framed = window.top !== window.self; } catch { framed = true; }
    if (framed) return showImage(URL.createObjectURL(blob)); // osadzony podgląd nie pozwala pobierać plików
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'fitowa-atlas.png';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, 'image/png');
}

let dragMode = 'rotate';
function applyDragMode() {
  viewer.setDragMode(dragMode);
  exView?.setDragMode(dragMode);
  const b = document.getElementById('drag-mode-btn'), str = UI[ui.getLang() === 'en' ? 'en' : 'pl'];
  b.setAttribute('aria-pressed', String(dragMode === 'pan'));
  b.title = dragMode === 'pan' ? str.dragPan : str.dragRotate;
  b.setAttribute('aria-label', b.title);
}
document.getElementById('drag-mode-btn').addEventListener('click', () => {
  if (document.body.dataset.mode === 'exercise') { dragMode = dragMode === 'pan' ? 'rotate' : 'pan'; applyDragMode(); } else setTool(tool === 'pan' ? 'select' : 'pan');
});

function applyBackdrop() {
  document.body.dataset.backdrop = backdrop;
  viewer.setBackdrop(backdrop);
  exView?.setBackdrop(backdrop);
}

// ---- pomoc: sterowanie widokiem ----
const navBtn = document.getElementById('nav-help-btn'), navPanel = document.getElementById('nav-help-panel');
function renderNavHelp() {
  const str = UI[ui.getLang() === 'en' ? 'en' : 'pl'];
  const touch = matchMedia('(pointer: coarse)').matches;
  navBtn.setAttribute('aria-label', str.navHelp);
  navBtn.title = str.navHelp;
  document.getElementById('nav-help-title').textContent = str.navHelp;
  document.getElementById('nav-reset').textContent = str.navReset;
  applyDragMode();
  applyTools();
  document.getElementById('backdrop-toggle').textContent = backdrop === 'paper' ? str.backdropDark : str.backdropPaper;
  const list = document.getElementById('nav-help-list');
  list.replaceChildren();
  for (const [k, v] of touch ? str.navTouch : str.navMouse) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k; dd.textContent = v;
    list.append(dt, dd);
  }
}
function setNavHelp(open) {
  navPanel.hidden = !open;
  navBtn.setAttribute('aria-expanded', String(open));
}
navBtn.addEventListener('click', () => setNavHelp(navPanel.hidden));
document.getElementById('nav-reset').addEventListener('click', () => {
  if (document.body.dataset.mode === 'exercise') exView?.resetView(); else viewer.resetView();
  setNavHelp(false);
});
document.getElementById('backdrop-toggle').addEventListener('click', () => {
  backdrop = backdrop === 'paper' ? 'dark' : 'paper';
  try { localStorage.setItem('atlas-backdrop', backdrop); } catch { /* brak dostępu do pamięci */ }
  applyBackdrop();
  renderNavHelp();
});
document.addEventListener('pointerdown', (e) => { if (!navPanel.hidden && !navPanel.contains(e.target) && !navBtn.contains(e.target)) setNavHelp(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setNavHelp(false); });
renderNavHelp();
applyBackdrop();
