// Oświetlenie studyjne (z próby spike/realism/lighting): tło z gradientem i winietą, proceduralne
// otoczenie z softboxami do odbić, światło kluczowe, wypełniające i dwie kontry przypięte do kamery,
// więc każdy kąt widzenia ma pełny układ. ACES, ekspozycja 1.0.
import * as THREE from 'three';

// 'dark' = czerń Fitowa; 'paper' = kremowy papier planszy atlasu (jak w atlasie Sobotty).
const BACKDROPS = {
  dark: ['#3a3a3c', '#1f1f21', '#000000'],
  paper: ['#efe6cf', '#e0d4b6', '#b9a880'],
};

function backgroundTexture(kind = 'dark') {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(256, 210, 10, 256, 256, 380);
  const stops = BACKDROPS[kind] || BACKDROPS.dark;
  gr.addColorStop(0, stops[0]); gr.addColorStop(0.45, stops[1]); gr.addColorStop(1, stops[2]);
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 512);
  const img = g.getImageData(0, 0, 512, 512); // szum ±2 przeciw pasmom gradientu
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 4;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function studioScene() {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true }));
  const pos = room.geometry.attributes.position, col = [];
  for (let i = 0; i < pos.count; i++) {
    const v = 0.02 + 0.06 * Math.max(0, pos.getY(i) / 20);
    col.push(v, v * 1.02, v * 1.08);
  }
  room.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  s.add(room);
  const panel = (w, h, p, k, tint = [1, 1, 1]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.material.color.setRGB(k * tint[0], k * tint[1], k * tint[2]);
    m.position.set(...p);
    m.lookAt(0, 1, 0);
    s.add(m);
  };
  panel(5, 4, [-6, 6, 7], 9, [1.0, 0.95, 0.88]); // kluczowe
  panel(6, 5, [9, 1.5, 5], 1.6, [0.88, 0.94, 1.0]); // wypełniające
  panel(1.0, 8, [-6, 3, -6], 14, [0.95, 0.97, 1.0]); // kontra lewa
  panel(1.0, 8, [6.5, 3, -5.5], 11, [0.95, 0.97, 1.0]); // kontra prawa
  panel(6, 6, [0, 12, 1], 2.2); // sufit
  const floor = new THREE.Mesh(new THREE.CircleGeometry(15, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.05, 0.05) }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1;
  s.add(floor);
  return s;
}

/** Studio w scenie. Zwraca { update(target), setBackdrop(kind) }; update wołać przed każdym renderem. */
export function createStudio(renderer, scene, camera, { exposure = 1.0, envIntensity = 0.7, backdrop = 'paper' } = {}) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = exposure;
  scene.background = backgroundTexture(backdrop);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = studioScene();
  scene.environment = pmrem.fromScene(envScene, 0.03).texture;
  scene.environmentIntensity = envIntensity;
  pmrem.dispose();
  envScene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  // [światło, przesunięcie w układzie kamery: x = prawo, y = góra, z = w stronę kamery]
  const rig = [
    [new THREE.DirectionalLight(0xfff0dc, 2.6), [-1.6, 2.2, 1.8]],
    [new THREE.DirectionalLight(0xfff2e0, 0.7), [2.4, 0.3, 1.2]],
    [new THREE.DirectionalLight(0xfff6ea, 1.7), [-1.8, 1.4, -2.2]],
    [new THREE.DirectionalLight(0xfff6ea, 1.3), [2.0, 1.0, -2.2]],
  ];
  for (const [l] of rig) scene.add(l, l.target);
  scene.add(new THREE.HemisphereLight(0xfff1e0, 0x2a2018, 0.35));
  const r = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), f = new THREE.Vector3();
  return {
    /** Tło 'dark' albo 'paper'; światła i materiały zostają te same. */
    setBackdrop(kind) {
      scene.background?.dispose?.();
      scene.background = backgroundTexture(kind);
    },
    update(target) {
      f.subVectors(camera.position, target).setY(0);
      if (f.lengthSq() < 1e-8) f.set(0, 0, 1);
      f.normalize();
      r.crossVectors(up, f).normalize();
      for (const [l, o] of rig) {
        l.target.position.copy(target);
        l.position.copy(target).addScaledVector(r, o[0]).addScaledVector(up, o[1]).addScaledVector(f, o[2]);
        l.target.updateMatrixWorld();
        l.updateMatrixWorld();
      }
      scene.environmentRotation.set(0, Math.atan2(f.x, f.z), 0);
    },
  };
}

/** Podłoga wygaszana do krawędzi (dla widoku ćwiczeń). */
export function createFloor(radius = 2.2) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#bbb'); gr.addColorStop(1, '#000');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), new THREE.MeshStandardMaterial({
    color: '#22262d', roughness: 0.9, transparent: true, alphaMap: new THREE.CanvasTexture(c), depthWrite: false,
  }));
  ground.rotation.x = -Math.PI / 2;
  return ground;
}
