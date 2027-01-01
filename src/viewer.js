import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { tuneControls } from './camera-controls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { SYSTEMS, HIDDEN_TISSUES, colorFor } from './config.js';
import { isTap, pickWithTolerance } from './pick.js';
import { createVisibility } from './visibility.js';
import { resolveMeshName } from './structures.js';
import { fetchModel } from './model-file.js';
import { normalizeStructureMeshes } from './parts.js';
import { createStudio } from './render/studio.js';
import { createTissueMaterial, ensureTissueAttributes, tissueKind } from './render/tissue.js';
import { addFiberAttributes } from './render/fibers.js';
import { currentQuality } from './render/quality.js';

/**
 * 3D scene: on-demand layers, tap-to-select with tolerance, highlight, hide/isolate.
 * onSelect({id, side, fallbackEn, system}) or onSelect(null) for a tap on empty space.
 */
export function createViewer(canvas, { onSelect = () => {}, onTool = () => {} } = {}) {
  const quality = currentQuality();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1.5 : 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 50);
  camera.position.set(0, 1, 4);
  scene.add(camera);
  const studio = createStudio(renderer, scene, camera);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 1, 0);
  let nav = null; // sterowanie rozszerzone: podpinane po zdefiniowaniu raycastAt

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const materials = new Map();
  const highlight = new THREE.MeshStandardMaterial({
    color: '#f2f2f2', emissive: '#8e8e8e', emissiveIntensity: 0.8, roughness: 0.5, side: THREE.DoubleSide,
  });
  const meshes = [];
  const visibility = createVisibility({ hiddenTissues: HIDDEN_TISSUES });
  let selected = [];
  let framed = false;
  const bodyCenter = new THREE.Vector3(0, 1, 0);

  // ---- rendering on demand ----
  let frameRequested = false;
  function render() {
    frameRequested = false;
    const moving = controls.update();
    studio.update(controls.target);
    renderer.render(scene, camera);
    if (moving) requestRender();
  }
  function requestRender() {
    if (!frameRequested) {
      frameRequested = true;
      requestAnimationFrame(render);
    }
  }
  controls.addEventListener('change', requestRender);

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    requestRender();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  function materialFor(kind, color) {
    const key = `${kind}|${color}`;
    let m = materials.get(key);
    if (!m) {
      m = createTissueMaterial(kind, { color, quality });
      materials.set(key, m);
    }
    return m;
  }

  function isShown(obj) {
    for (let o = obj; o; o = o.parent) if (!o.visible) return false;
    return true;
  }

  /** Fit `objects` in view; with fromOutside, look from the side of the body the objects are on. */
  function frame(objects, { fromOutside = false } = {}) {
    const box = new THREE.Box3();
    for (const o of [].concat(objects)) box.expandByObject(o);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 0.02);
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const dist = (radius / Math.sin(fov / 2)) * (camera.aspect < 1 ? 1.25 / camera.aspect : 1.05);
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (!framed) dir.set(0, 0, 1);
    if (fromOutside) {
      const out = center.clone().sub(bodyCenter);
      out.y = 0;
      if (out.length() > 0.02) dir.copy(out.normalize()).setY(0.15).normalize();
    }
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(dir, Math.min(dist, 12));
    controls.update();
    if (!framed && nav) nav.saveHome();
    requestRender();
  }

  async function loadLayer(system) {
    // Pobieramy plik sami (względny URL) i parsujemy w pamięci: bez dodatkowych żądań loadera.
    const gltf = await loader.parseAsync(await fetchModel(system), '');
    const root = gltf.scene;
    root.name = `layer:${system}`;
    const added = normalizeStructureMeshes(root);
    root.updateMatrixWorld(true);
    if (system === 'muscles' && quality === 'high') addFiberAttributes(added);
    for (const o of added) {
      o.userData.system = system;
      ensureTissueAttributes(o.geometry);
      const { tissue, part } = o.userData;
      o.material = materialFor(tissueKind(system, part, tissue), colorFor(system, tissue, o.userData.name, part));
      o.userData.baseMaterial = o.material;
    }
    meshes.push(...added);
    visibility.applyTo(added);
    scene.add(root);
    if (!framed) {
      new THREE.Box3().setFromObject(root).getCenter(bodyCenter);
      frame(root);
      framed = true;
    }
    requestRender();
    return root;
  }

  // ---- narzędzia: wskazywanie, wycinanie (ukrywanie kliknięciem), zaznaczanie kolorem ----
  let tool = 'select', markColor = '#e5342a';
  const cutStack = []; // kolejne wycięcia: listy siatek
  const markStack = []; // kolejne zaznaczenia: { list, previous: kolory sprzed zmiany }
  const markMaterials = new Map();
  function markMaterial(color) {
    let m = markMaterials.get(color);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.55, side: THREE.DoubleSide });
      markMaterials.set(color, m);
    }
    return m;
  }
  const restMaterial = (m) => (m.userData.markColor ? markMaterial(m.userData.markColor) : m.userData.baseMaterial);
  function toolChanged() {
    onTool({ tool, cuts: cutStack.length, marks: meshes.filter((m) => m.userData.markColor).length });
    requestRender();
  }

  function setHighlight(list) {
    for (const m of selected) m.material = restMaterial(m);
    selected = list;
    for (const m of selected) m.material = highlight;
    requestRender();
  }

  function meshesOf(id, side = null) {
    return meshes.filter((m) => {
      const r = resolveMeshName(m.name);
      return r.id === id && (!side || r.side === side);
    });
  }

  function describe(mesh) {
    const { id, side } = resolveMeshName(mesh.name);
    return { id, side, fallbackEn: mesh.userData.name || id, system: mesh.userData.system };
  }

  // ---- picking ----
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function raycastAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(meshes.filter(isShown), false);
    return hits[0] || null;
  }

  nav = tuneControls(controls, camera, canvas, { raycastAt, onChange: () => requestRender(), active: () => document.body.dataset.mode !== 'exercise' });

  let down = null;
  canvas.addEventListener('pointerdown', (e) => {
    down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || !e.isPrimary || e.button !== 0) return;
    const up = { x: e.clientX, y: e.clientY, t: performance.now() };
    const start = down;
    down = null;
    if (!isTap(start, up)) return;
    const radius = e.pointerType === 'touch' ? 18 : 8;
    const hit = pickWithTolerance(raycastAt, up.x, up.y, radius);
    if (!hit) {
      if (tool !== 'select') return; // wycinanie i zaznaczanie: pudło nic nie zmienia
      setHighlight([]);
      onSelect(null);
      return;
    }
    const info = describe(hit.object);
    const list = meshesOf(info.id, info.side); // wszystkie części struktury (brzusiec i ścięgno)
    if (tool === 'cut') {
      setHighlight([]);
      onSelect(null);
      for (const m of list) visibility.hide(meshes, m);
      cutStack.push(list);
      return toolChanged();
    }
    if (tool === 'mark') {
      setHighlight([]);
      onSelect(null);
      const previous = list.map((m) => m.userData.markColor || null);
      const same = previous.every((c) => c === markColor);
      for (const m of list) { m.userData.markColor = same ? null : markColor; m.material = restMaterial(m); }
      markStack.push({ list, previous });
      return toolChanged();
    }
    setHighlight(list);
    onSelect(info);
  });

  return {
    loadLayer,
    requestRender,
    /** Select a structure by id (both sides unless `side`), make it visible and frame it. */
    select(id, side = null, { focus = true } = {}) {
      const list = meshesOf(id, side);
      if (!list.length) return null;
      visibility.reveal(meshes, list);
      setHighlight(list);
      if (focus) frame(list, { fromOutside: true });
      return describe(list[0]);
    },
    clearSelection() {
      setHighlight([]);
    },
    hideSelected() {
      for (const m of selected) visibility.hide(meshes, m);
      setHighlight([]);
    },
    isolateSelected() {
      if (selected.length) visibility.isolate(meshes, selected[0]);
      requestRender();
    },
    showAll() {
      visibility.showAll(meshes);
      cutStack.length = 0;
      toolChanged();
    },
    /** Narzędzie kliknięcia: 'select' (nazwa), 'cut' (ukrywa strukturę), 'mark' (barwi strukturę). */
    setTool(next) { tool = ['cut', 'mark'].includes(next) ? next : 'select'; toolChanged(); },
    setMarkColor(color) { markColor = color; },
    undoCut() {
      const list = cutStack.pop();
      if (list) visibility.reveal(meshes, list);
      toolChanged();
    },
    restoreCuts() {
      while (cutStack.length) visibility.reveal(meshes, cutStack.pop());
      toolChanged();
    },
    undoMark() {
      const last = markStack.pop();
      if (last) last.list.forEach((m, i) => { m.userData.markColor = last.previous[i]; if (!selected.includes(m)) m.material = restMaterial(m); });
      toolChanged();
    },
    clearMarks() {
      markStack.length = 0;
      for (const m of meshes) if (m.userData.markColor) { m.userData.markColor = null; if (!selected.includes(m)) m.material = restMaterial(m); }
      toolChanged();
    },
    /** Obraz sceny jako płótno (do zapisu PNG): render i odczyt w tej samej klatce. */
    snapshot() {
      studio.update(controls.target);
      renderer.render(scene, camera);
      const c = document.createElement('canvas');
      c.width = canvas.width; c.height = canvas.height;
      c.getContext('2d').drawImage(canvas, 0, 0);
      return c;
    },
    setTissueVisible(shown) {
      visibility.setTissuesVisible(meshes, shown);
      requestRender();
    },
    frame,
    /** Ustawienie kamery (testy, zrzuty porównawcze). */
    setCamera(position, target) {
      camera.position.set(...position);
      controls.target.set(...target);
      controls.update();
      requestRender();
    },
    cameraState: () => ({ position: camera.position.toArray(), target: controls.target.toArray() }),
    resetView: () => nav.reset(),
    setDragMode: (mode) => nav.setDragMode(mode),
    setBackdrop(kind) { studio.setBackdrop(kind); requestRender(); },
    stats: () => ({ meshes: meshes.length, selected: selected.map((m) => m.name), hidden: meshes.filter((m) => m.userData.hiddenByUser).length, marked: meshes.filter((m) => m.userData.markColor).length, tool, quality, drawCalls: renderer.info.render.calls }),
  };
}
