// Widok 3D ćwiczenia: kości i mięśnie z atlasu w ruchu, kolor mięśni z danych ćwiczenia.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { tuneControls } from '../camera-controls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { fetchModel } from '../model-file.js';
import { normalizeStructureMeshes } from '../parts.js';
import { resolveMeshName } from '../structures.js';
import { HIDDEN_TISSUES } from '../config.js';
import { isTap, pickWithTolerance } from '../pick.js';
import { poseAngles, phaseAt, musclesNow, entryFor } from './exercise-data.js';
import { createPlayer } from './player.js';
import { fingerLines, segmentLines, skinWeights, worldVerts } from './rig.js';
import { createRig, createSupport, applyPose, contactWorld } from './pose.js';
import { createProps } from './props.js';
import REST from './rig-rest.json';
import { heatColor, ROLE_COLORS, ESTIMATE_OPACITY } from './heat.js';
import { dqsAttribute, bellyAttribute, patchDeform, bulgeFor, BULGE_RE } from './deform.js';
import { createStudio, createFloor } from '../render/studio.js';
import { createTissueMaterial, ensureTissueAttributes } from '../render/tissue.js';
import { addFiberAttributes } from '../render/fibers.js';
import { currentQuality } from '../render/quality.js';

const ACCENT = '#f2f2f2'; // zaznaczenie: biel akcji Fitowa
const FASCIA_ID = /(^fascia_|_fascia(_|$))/;

/**
 * onFrame({exercise, t, playing, speed, phase, angles, muscles}) every rendered frame;
 * onSelect({id, side, fallbackEn} | null) on tap. The model loads once; setExercise switches the motion.
 */
export function createExerciseView(canvas, { exercise: firstExercise, onSelect = () => {}, onFrame = () => {} }) {
  let exercise = firstExercise;
  const quality = currentQuality();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'low' ? 1.5 : 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 50);
  camera.position.set(1.9, 1.0, 2.1);
  const studio = createStudio(renderer, scene, camera);
  const ground = createFloor();
  scene.add(ground);
  // Miękki cień kontaktowy pod stopami zamiast mapy cieni: połowa kosztu rysowania na każdym urządzeniu.
  const blob = document.createElement('canvas');
  blob.width = blob.height = 128;
  const g2 = blob.getContext('2d');
  const grad = g2.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.7)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g2.fillStyle = grad;
  g2.fillRect(0, 0, 128, 128);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.7),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blob), transparent: true, depthWrite: false }));
  contact.rotation.x = -Math.PI / 2;
  contact.position.set(0, 0.002, 0.03);
  scene.add(contact);
  const propsRoot = new THREE.Group();
  scene.add(propsRoot);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 0.75, 0.05);
  let nav = null;

  let player = createPlayer({ duration: exercise.duration });
  let support = null; // stan podparcia bieżącego ćwiczenia (pose.js)
  let props = null;
  let rig = null;
  let colorMode = 'activity';
  let dirty = 3;
  const markDirty = () => { dirty = 2; };
  controls.addEventListener('change', markDirty);

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // na wąskim ekranie panele zasłaniają dół: przesuń obraz, żeby model był w wolnej, górnej części
    if (w < 700 && w < h) camera.setViewOffset(w, h, 0, Math.round(h * 0.2), w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    markDirty();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---- materiały ----
  // Materiały tkanek (src/render/tissue.js) z łatką deformacji: DQS na nogach i zgrubienie brzuśca.
  const mat = (kind, color, extra = {}) => patchDeform(createTissueMaterial(kind, { color, quality, extra }));
  const boneMat = mat('bone', '#d9ccb2');
  const tendonMat = mat('tendon', '#cfc5b2');
  const restMuscleMats = ['#7a3129', '#83372e', '#743027'].map((c) => mat('muscle', c));
  const highlight = mat('generic', ACCENT, { emissive: '#8e8e8e', emissiveIntensity: 0.8 });
  const entryMats = new Map(); // wpis mięśnia ćwiczenia → materiał (kolor co klatkę)
  const matPool = []; // materiały wpisów używane ponownie między ćwiczeniami (bez kompilacji shaderów przy zmianie)

  const meshes = [];
  const muscleBellies = []; // siatki brzuśców, którym ćwiczenie może nadać kolor
  let selected = [];

  /** Przypisuje materiały wpisów bieżącego ćwiczenia do mięśni (z uwzględnieniem strony ciała). */
  function assignMaterials() {
    for (const m of selected) m.material = m.userData.baseMaterial;
    selected = [];
    entryMats.clear();
    exercise.muscles.forEach((m, i) => {
      if (!matPool[i]) matPool[i] = mat('muscle', '#888888', { emissive: '#000000' });
      entryMats.set(m, matPool[i]);
    });
    for (const sm of muscleBellies) {
      const entry = entryFor(exercise, sm.userData.id, sm.userData.side);
      sm.material = entry ? entryMats.get(entry) : sm.userData.restMaterial;
    }
  }

  const camFrom = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpB = new THREE.Box3();
  /** Kamera na całe ćwiczenie: obejmuje ciało we wszystkich fazach ruchu. */
  function frameCamera() {
    tmpB.makeEmpty();
    const st = createSupport(exercise);
    for (let i = 0; i <= 8; i++) {
      applyPose(rig, poseAngles(exercise, i / 8), st);
      for (const n of Object.keys(rig.contacts)) tmpB.expandByPoint(contactWorld(rig, n, tmpA));
    }
    const c = tmpB.getCenter(new THREE.Vector3()), size = tmpB.getSize(tmpA);
    const r = Math.max(size.x, size.y, size.z, 1.1);
    const cam = exercise.camera || {};
    controls.target.copy(cam.target ? camFrom.fromArray(cam.target) : c);
    // domyślnie widok z przodu z boku, lekko z góry; przy leżeniu trochę wyżej
    const dir = cam.position ? camFrom.fromArray(cam.position).sub(controls.target) : camFrom.set(0.62, size.y < 0.8 ? 0.42 : 0.16, 0.68).normalize().multiplyScalar(r * 2.25 * Math.max(1, 0.85 / camera.aspect) * (camera.view ? Math.min(1.8, Math.max(1, size.y / 0.8)) : 1)); // telefon: wysoka poza musi zmieścić się nad panelem
    camera.position.copy(controls.target).add(dir);
    controls.update();
    if (nav) nav.saveHome();
  }

  function setExercise(next) {
    exercise = next;
    const wasPlaying = player.playing;
    player = createPlayer({ duration: exercise.duration });
    if (!wasPlaying) player.pause(); // zatrzymany widok (np. ukryta zakładka) zostaje zatrzymany
    support = createSupport(exercise);
    if (props) props.dispose();
    props = createProps(exercise, support);
    propsRoot.add(props.group);
    if (rig) { assignMaterials(); frameCamera(); }
    dirty = 3;
  }

  async function load() {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const roots = await Promise.all(['bones', 'muscles'].map(async (k) => (await loader.parseAsync(await fetchModel(k), '')).scene));
    roots.forEach((r) => scene.add(r));
    scene.updateMatrixWorld(true);
    const boneMeshes = normalizeStructureMeshes(roots[0]);
    const muscleMeshes = normalizeStructureMeshes(roots[1]);
    if (quality === 'high') addFiberAttributes(muscleMeshes); // w pozie spoczynkowej, przed skórowaniem
    for (const m of [...boneMeshes, ...muscleMeshes]) ensureTissueAttributes(m.geometry);
    const built = createRig(REST);
    const J = built.J;
    scene.add(built.root);
    const lines = segmentLines(J), fingers = fingerLines(J);
    const hipY = (J.hipl.y + J.hipr.y) / 2;
    const skin = (mesh, isBone) => {
      const { id, side } = resolveMeshName(mesh.name);
      const wv = worldVerts(mesh);
      const { indices, weights } = skinWeights(wv, { name: mesh.name, side, isBone, lines, fingers, hipY });
      mesh.geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
      mesh.geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
      mesh.geometry.setAttribute('aDqs', new THREE.Float32BufferAttribute(dqsAttribute(indices, weights), 1));
      if (!isBone && mesh.userData.part !== 'tendon' && BULGE_RE.test(id)) {
        const { belly, dir } = bellyAttribute(mesh.geometry, wv, 1 / mesh.matrixWorld.getMaxScaleOnAxis());
        mesh.geometry.setAttribute('aBelly', new THREE.Float32BufferAttribute(belly, 1));
        mesh.geometry.setAttribute('aBulgeDir', new THREE.Float32BufferAttribute(dir, 3));
      }
      const sm = new THREE.SkinnedMesh(mesh.geometry, mesh.material);
      sm.name = mesh.name;
      sm.userData = { ...mesh.userData, id, side };
      sm.position.copy(mesh.position); sm.quaternion.copy(mesh.quaternion); sm.scale.copy(mesh.scale);
      sm.frustumCulled = false;
      mesh.parent.add(sm);
      mesh.parent.remove(mesh);
      sm.updateMatrixWorld(true);
      sm.bind(built.skeleton, sm.matrixWorld.clone());
      meshes.push(sm);
      return sm;
    };
    for (const m of boneMeshes) { m.material = boneMat; skin(m, true); }
    let i = 0;
    for (const m of muscleMeshes) {
      const { id } = resolveMeshName(m.name);
      const hidden = HIDDEN_TISSUES.includes(m.userData.tissue) || FASCIA_ID.test(id);
      const tendon = m.userData.part === 'tendon';
      m.material = tendon ? tendonMat : restMuscleMats[i++ % restMuscleMats.length];
      const sm = skin(m, false);
      sm.visible = !hidden;
      if (!tendon) { sm.userData.restMaterial = sm.material; muscleBellies.push(sm); }
    }
    rig = built;
    setExercise(exercise);
    markDirty();
  }

  function paint(muscles) {
    for (const m of muscles) {
      const em = entryMats.get(m.entry);
      if (!em) continue;
      const role = ROLE_COLORS[m.role];
      em.userData.uBulge.value = bulgeFor(m.mvic);
      if (colorMode === 'activity') {
        if (m.mvic === null) {
          em.color.set(role); em.emissive.set('#000000');
          em.transparent = true; em.opacity = ESTIMATE_OPACITY;
        } else {
          const c = heatColor(m.mvic);
          em.color.set(c); em.emissive.set(c); em.emissiveIntensity = 0.15 + (0.45 * Math.min(m.mvic, 70)) / 70;
          em.transparent = false; em.opacity = 1;
        }
      } else {
        em.color.set(role); em.emissive.set(role);
        em.emissiveIntensity = m.mvic === null ? 0.1 : 0.1 + (0.4 * Math.min(m.mvic, 70)) / 70;
        em.transparent = m.mvic === null; em.opacity = m.mvic === null ? ESTIMATE_OPACITY : 1;
      }
    }
  }

  /** Zaznaczony mięsień ma to samo zgrubienie co jego materiał bazowy (inaczej „klęśnie” po kliknięciu). */
  function syncHighlightBulge() {
    const base = selected.length ? selected[0].userData.baseMaterial : null;
    highlight.userData.uBulge.value = base && base.userData.uBulge ? base.userData.uBulge.value : 0;
  }

  function setHighlight(list) {
    for (const m of selected) m.material = m.userData.baseMaterial;
    selected = list;
    for (const m of selected) { m.userData.baseMaterial = m.material; m.material = highlight; }
    markDirty();
  }

  // ---- klik ----
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  function raycastAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObjects(meshes.filter(shown), false)[0] || null;
  }
  nav = tuneControls(controls, camera, canvas, { raycastAt, onChange: () => markDirty(), active: () => document.body.dataset.mode === 'exercise' });
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down || !e.isPrimary || e.button !== 0) return;
    const up = { x: e.clientX, y: e.clientY, t: performance.now() };
    const start = down; down = null;
    if (!isTap(start, up)) return;
    const hit = pickWithTolerance(raycastAt, up.x, up.y, e.pointerType === 'touch' ? 18 : 8);
    if (!hit) { setHighlight([]); onSelect(null); return; }
    const { id, side } = hit.object.userData;
    setHighlight(meshes.filter((m) => m.userData.id === id && m.userData.side === side));
    onSelect({ id, side, fallbackEn: hit.object.userData.name || id });
  });

  // ---- pętla ----
  const stats = { logic: 0, render: 0, ui: 0, frames: 0 };
  let last = performance.now(), running = true;
  const ready = load();
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    controls.update();
    if (!rig) return;
    if (!player.playing && dirty <= 0) return;
    dirty--;
    const t0 = performance.now();
    player.tick(dt);
    const t = player.progress();
    const angles = applyPose(rig, poseAngles(exercise, t), support);
    props.update(rig);
    // cień kontaktowy pod środkiem ciała
    contactWorld(rig, 'sacrum', tmpA);
    contact.position.set(tmpA.x, 0.002, tmpA.z);
    const muscles = musclesNow(exercise, t);
    paint(muscles);
    syncHighlightBulge();
    const t1 = performance.now();
    studio.update(controls.target);
    renderer.render(scene, camera);
    const t2 = performance.now();
    onFrame({ exercise, t, playing: player.playing, speed: player.speed, phase: phaseAt(exercise, t), angles, muscles });
    stats.logic = t1 - t0; stats.render = t2 - t1; stats.ui = performance.now() - t2; stats.frames++;
  }
  requestAnimationFrame(frame);

  return {
    ready,
    play() { player.play(); markDirty(); },
    pause() { player.pause(); markDirty(); },
    toggle() { player.toggle(); markDirty(); },
    seek(t01) { player.seek(t01); markDirty(); },
    setSpeed(s) { player.setSpeed(s); markDirty(); },
    setColorMode(mode) { colorMode = mode; markDirty(); },
    setExercise,
    exerciseId: () => exercise.id,
    select(id, side = null) {
      setHighlight(id ? meshes.filter((m) => m.userData.id === id && (!side || m.userData.side === side)) : []);
    },
    stats: () => ({ ...stats, quality, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    cameraState: () => ({ position: camera.position.toArray(), target: controls.target.toArray(), t: player.progress() }),
    /** Ustawienie kamery (testy, zrzuty porównawcze). */
    setCamera(position, target) { camera.position.set(...position); controls.target.set(...target); controls.update(); markDirty(); },
    resetView: () => nav.reset(),
    setDragMode: (mode) => nav.setDragMode(mode),
    setBackdrop(kind) { studio.setBackdrop(kind); ground.material.color.set(kind === 'paper' ? '#b9ab88' : '#22262d'); markDirty(); },
    dispose() { running = false; renderer.dispose(); },
  };
}
