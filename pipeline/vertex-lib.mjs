// Czyste funkcje przebiegu wierzchołków (pipeline, Node): spawanie siatek płaskich,
// okluzja otoczenia i odległość od ścięgna. Używane przez pipeline/vertex_pass.mjs.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const keyOf = (P, v, q) => `${Math.round(P[3 * v] * q)},${Math.round(P[3 * v + 1] * q)},${Math.round(P[3 * v + 2] * q)}`;

/** Eksport z płaskim cieniowaniem rozspawuje wierzchołki: kilka kopii tej samej pozycji na każdą ścianę. */
export function isFlatShaded(pos, ratio = 2.5) {
  const n = pos.length / 3;
  if (n < 8) return false;
  const seen = new Set();
  for (let v = 0; v < n; v++) seen.add(keyOf(pos, v, 1e6));
  return n > ratio * seen.size;
}

/**
 * Spawa wierzchołki po pozycji i liczy normalne ważone polem; narożnik bierze tylko ściany odchylone
 * mniej niż angleDeg od własnej ściany (ostrzejsze krawędzie zostają twarde przez rozdzielenie wierzchołka).
 */
export function weldSmooth({ pos: P, idx: I }, angleDeg = 60) {
  const cosA = Math.cos((angleDeg * Math.PI) / 180) - 1e-6;
  const nv = P.length / 3, key = new Map(), remap = new Uint32Array(nv), pos = [];
  for (let v = 0; v < nv; v++) {
    const k = keyOf(P, v, 1e6);
    let id = key.get(k);
    if (id === undefined) { id = pos.length / 3; key.set(k, id); pos.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]); }
    remap[v] = id;
  }
  const tri = Uint32Array.from(I, (i) => remap[i]);
  const nt = tri.length / 3, fn = new Float32Array(nt * 3), fu = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = tri[3 * t] * 3, b = tri[3 * t + 1] * 3, c = tri[3 * t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    fn[3 * t] = x; fn[3 * t + 1] = y; fn[3 * t + 2] = z;
    const l = Math.hypot(x, y, z) || 1;
    fu[3 * t] = x / l; fu[3 * t + 1] = y / l; fu[3 * t + 2] = z / l;
  }
  const nW = pos.length / 3, start = new Uint32Array(nW + 1);
  for (const v of tri) start[v + 1]++;
  for (let v = 0; v < nW; v++) start[v + 1] += start[v];
  const fill = start.slice(), vf = new Uint32Array(tri.length);
  for (let i = 0; i < tri.length; i++) vf[fill[tri[i]]++] = (i / 3) | 0;
  const outP = [], outN = [], outI = new Uint32Array(tri.length), vkey = new Map();
  for (let i = 0; i < tri.length; i++) {
    const v = tri[i], t = (i / 3) | 0;
    let x = 0, y = 0, z = 0, sig = '';
    for (let j = start[v]; j < start[v + 1]; j++) {
      const f = vf[j];
      if (fu[3 * f] * fu[3 * t] + fu[3 * f + 1] * fu[3 * t + 1] + fu[3 * f + 2] * fu[3 * t + 2] >= cosA) {
        x += fn[3 * f]; y += fn[3 * f + 1]; z += fn[3 * f + 2]; sig += `${f},`;
      }
    }
    const k = `${v}|${sig}`;
    let id = vkey.get(k);
    if (id === undefined) {
      const l = Math.hypot(x, y, z) || 1;
      id = outP.length / 3;
      vkey.set(k, id);
      outP.push(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]);
      outN.push(x / l, y / l, z / l);
    }
    outI[i] = id;
  }
  return { pos: new Float32Array(outP), nrm: new Float32Array(outN), idx: outI };
}

/** Dla każdego punktu brzuśca: odległość do najbliższego punktu ścięgna / maxDist, obcięta do 1. */
export function tendonDistance(bellyPos, tendonPos, maxDist = 0.03) {
  const n = bellyPos.length / 3, out = new Float32Array(n).fill(1);
  if (!tendonPos.length) return out;
  const cell = maxDist, grid = new Map();
  const ck = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let i = 0; i < tendonPos.length / 3; i++) {
    const k = ck(tendonPos[3 * i], tendonPos[3 * i + 1], tendonPos[3 * i + 2]);
    let a = grid.get(k);
    if (!a) grid.set(k, (a = []));
    a.push(i);
  }
  for (let i = 0; i < n; i++) {
    const x = bellyPos[3 * i], y = bellyPos[3 * i + 1], z = bellyPos[3 * i + 2];
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    let best = maxDist;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const a = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
      if (!a) continue;
      for (const j of a) {
        const d = Math.hypot(x - tendonPos[3 * j], y - tendonPos[3 * j + 1], z - tendonPos[3 * j + 2]);
        if (d < best) best = d;
      }
    }
    out[i] = best / maxDist;
  }
  return out;
}

/** BVH dla trójkątów (pos w metrach świata, idx albo null = trójkąty po kolei). */
export function buildBvh(pos, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (idx) g.setIndex(new THREE.BufferAttribute(idx, 1));
  return new MeshBVH(g);
}

// Kierunki na półkuli rozłożone złotym kątem, ważone cosinusem (więcej blisko normalnej).
function hemisphere(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt((i + 0.5) / n), phi = i * 2.399963229728653;
    out.push([r * Math.cos(phi), r * Math.sin(phi), Math.sqrt(Math.max(0, 1 - r * r))]);
  }
  return out;
}

/**
 * Okluzja otoczenia per punkt: udział promieni (półkula wokół normalnej) nietrafiających w żadną bryłę
 * w promieniu maxDist. 1 = całkiem odsłonięty, 0 = całkiem zasłonięty.
 */
export function ambientOcclusion(points, normals, bvhs, { rays = 24, maxDist = 0.04, bias = 2e-4 } = {}) {
  const dirs = hemisphere(rays), n = points.length / 3, out = new Float32Array(n);
  const ray = new THREE.Ray(), N = new THREE.Vector3(), T = new THREE.Vector3(), B = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    N.set(normals[3 * i], normals[3 * i + 1], normals[3 * i + 2]).normalize();
    T.set(Math.abs(N.x) < 0.9 ? 1 : 0, Math.abs(N.x) < 0.9 ? 0 : 1, 0).cross(N).normalize();
    B.crossVectors(N, T);
    let open = 0;
    for (const [a, b, c] of dirs) {
      ray.origin.set(points[3 * i], points[3 * i + 1], points[3 * i + 2]).addScaledVector(N, bias);
      ray.direction.set(0, 0, 0).addScaledVector(T, a).addScaledVector(B, b).addScaledVector(N, c).normalize();
      let blocked = false;
      for (const bvh of bvhs) {
        const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, maxDist);
        if (hit && hit.distance <= maxDist) { blocked = true; break; }
      }
      if (!blocked) open++;
    }
    out[i] = open / rays;
  }
  return out;
}

/**
 * Część siatek źródła ma normalne skierowane do środka (przy DoubleSide nie widać tego w obrazie),
 * a wtedy promienie okluzji idą w głąb bryły. Na próbce wierzchołków porównujemy odsłonięcie
 * w stronę normalnej i przeciwną; zwraca true, jeśli normalne trzeba odwrócić.
 */
export function normalsPointInward(points, normals, bvhs, opts = {}, sample = 192) {
  const n = points.length / 3;
  if (!n) return false;
  const step = Math.max(1, Math.floor(n / sample));
  const P = [], N = [], M = [];
  for (let i = 0; i < n; i += step) {
    P.push(points[3 * i], points[3 * i + 1], points[3 * i + 2]);
    N.push(normals[3 * i], normals[3 * i + 1], normals[3 * i + 2]);
    M.push(-normals[3 * i], -normals[3 * i + 1], -normals[3 * i + 2]);
  }
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const o = { rays: 12, maxDist: 0.04, ...opts };
  const out = mean(ambientOcclusion(new Float32Array(P), new Float32Array(N), bvhs, o));
  const inv = mean(ambientOcclusion(new Float32Array(P), new Float32Array(M), bvhs, o));
  return inv > out + 0.05;
}
