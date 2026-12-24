// Proceduralne włókna mięśni bez UV (z próby spike/realism/fibers).
// CPU: dla każdej siatki brzuśca/ścięgna w pozie spoczynkowej (świat, metry) liczymy atrybut fiberQ:
//   xy = współrzędna „poprzeczna” (która to wiązka; stała wzdłuż włókna), z = położenie wzdłuż włókna.
//   Poprzeczna to kąt (punkt na okręgu * promień), a nie odległość od osi: odległość zmienia się wzdłuż
//   włókna na wypukłym brzuścu i dawała kropki zamiast pasm. Atrybut to zwykłe liczby, więc po skórowaniu
//   wzór jedzie razem z mięśniem.
// GPU: szum 3D z fiberQ (oś z mocno ściśnięta) -> pasma; moduluje kolor, szorstkość i normalną (bump analityczny).
import * as THREE from 'three';

const tmp = new THREE.Vector3();

function worldPositions(mesh) {
  const pos = mesh.geometry.attributes.position;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    tmp.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    out[i * 3] = tmp.x; out[i * 3 + 1] = tmp.y; out[i * 3 + 2] = tmp.z;
  }
  return out;
}

function centroid(P) {
  const c = new THREE.Vector3();
  const n = P.length / 3;
  for (let i = 0; i < n; i++) { c.x += P[i * 3]; c.y += P[i * 3 + 1]; c.z += P[i * 3 + 2]; }
  return c.multiplyScalar(1 / Math.max(n, 1));
}

/** PCA: trzy osie (malejąca wariancja) i wartości własne; iteracja potęgowa z deflacją. */
function pca(P, c) {
  const n = P.length / 3;
  const M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const d = [P[i * 3] - c.x, P[i * 3 + 1] - c.y, P[i * 3 + 2] - c.z];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) M[r * 3 + k] += d[r] * d[k] / n;
  }
  const axes = [], vals = [];
  for (let e = 0; e < 2; e++) {
    let v = new THREE.Vector3(0.3 + e, 1 - e, 0.2 + e * 0.5).normalize(), lam = 0;
    for (let it = 0; it < 60; it++) {
      const w = new THREE.Vector3(M[0] * v.x + M[1] * v.y + M[2] * v.z, M[3] * v.x + M[4] * v.y + M[5] * v.z, M[6] * v.x + M[7] * v.y + M[8] * v.z);
      for (const a of axes) w.addScaledVector(a, -w.dot(a));
      lam = w.length(); v = w.normalize();
    }
    axes.push(v); vals.push(lam);
  }
  const a3 = new THREE.Vector3().crossVectors(axes[0], axes[1]).normalize();
  const m3 = new THREE.Vector3(M[0] * a3.x + M[1] * a3.y + M[2] * a3.z, M[3] * a3.x + M[4] * a3.y + M[5] * a3.z, M[6] * a3.x + M[7] * a3.y + M[8] * a3.z);
  axes.push(a3); vals.push(m3.dot(a3));
  return { axes, vals };
}

const setQ = (mesh, Q) => mesh.geometry.setAttribute('fiberQ', new THREE.Float32BufferAttribute(Q, 3));

/** Basis (e1, e2) prostopadła do osi ax, e1 możliwie blisko „szerokości” mięśnia. */
function perpBasis(ax, hint) {
  const e1 = hint.clone().addScaledVector(ax, -hint.dot(ax));
  if (e1.lengthSq() < 1e-8) e1.set(1, 0, 0).addScaledVector(ax, -ax.x);
  e1.normalize();
  return [e1, new THREE.Vector3().crossVectors(ax, e1)];
}

/**
 * Włókna równoległe do osi ax przez c.
 * Mięsień okrągły w przekroju: poprzeczna = kąt wokół osi (okrąg * średni promień).
 * Mięsień płaski (taśma): poprzeczna = współrzędna wzdłuż szerokości.
 */
function parallelField(P, c, ax, widthHint, flat) {
  const [e1, e2] = perpBasis(ax, widthHint);
  const n = P.length / 3, Q = new Float32Array(n * 3);
  let Rm = 0;
  for (let i = 0; i < n; i++) {
    tmp.set(P[i * 3] - c.x, P[i * 3 + 1] - c.y, P[i * 3 + 2] - c.z);
    Rm += Math.hypot(tmp.dot(e1), tmp.dot(e2)) / n;
  }
  for (let i = 0; i < n; i++) {
    tmp.set(P[i * 3] - c.x, P[i * 3 + 1] - c.y, P[i * 3 + 2] - c.z);
    const u = tmp.dot(ax), x = tmp.dot(e1), y = tmp.dot(e2);
    if (flat) { Q[i * 3] = x; Q[i * 3 + 1] = 0; } else {
      const a = Math.atan2(y, x);
      Q[i * 3] = Math.cos(a) * Rm; Q[i * 3 + 1] = Math.sin(a) * Rm;
    }
    Q[i * 3 + 2] = u;
  }
  return Q;
}

/**
 * Wachlarz zbieżny w E: poprzeczna = azymut kierunku z E w płaszczyźnie wachlarza (normalna = 3. oś PCA),
 * bez „wysokości” (ta zmienia się wzdłuż włókna na zakrzywionym brzuścu).
 */
function fanField(P, E, planeN, R) {
  const [e1, e2] = perpBasis(planeN, new THREE.Vector3(0, 1, 0));
  const n = P.length / 3, Q = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    tmp.set(P[i * 3] - E.x, P[i * 3 + 1] - E.y, P[i * 3 + 2] - E.z);
    const d = tmp.length();
    const a = Math.atan2(tmp.dot(e2), tmp.dot(e1));
    Q[i * 3] = Math.cos(a) * R; Q[i * 3 + 1] = Math.sin(a) * R; Q[i * 3 + 2] = d;
  }
  return Q;
}

/**
 * Pole włókien dla wszystkich siatek mięśni (przed skórowaniem, po scene.updateMatrixWorld).
 * Brzusiec: wierzchołki ścięgien tej samej struktury dzielimy na dwa końce wzdłuż osi PCA brzuśca;
 *   dwa końce -> włókna równoległe do osi koniec–koniec, jeden -> wachlarz z tego końca, brak -> oś PCA.
 * Ścięgno: włókna od strony brzuśca do kości (oś: środek brzuśca -> środek ścięgna), bez brzuśca -> oś PCA.
 */
export function addFiberAttributes(muscleMeshes) {
  const groups = new Map();
  for (const m of muscleMeshes) {
    const k = (m.parent ? m.parent.uuid : '') + '|' + m.name;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  const stat = { parallel: 0, flat: 0, fan: 0, pca: 0, tendon: 0 };
  for (const arr of groups.values()) {
    const bellies = arr.filter((m) => m.userData.part !== 'tendon');
    const tendons = arr.filter((m) => m.userData.part === 'tendon');
    const TP = tendons.map(worldPositions);
    let bellyC = null;
    for (const b of bellies) {
      const P = worldPositions(b);
      const c = centroid(P);
      bellyC = bellyC || c;
      const { axes, vals } = pca(P, c);
      const a = axes[0];
      const flat = vals[2] / Math.max(vals[1], 1e-12) < 0.25;
      const ends = [[new THREE.Vector3(), 0], [new THREE.Vector3(), 0]];
      let total = 0;
      for (const T of TP) {
        for (let i = 0; i < T.length / 3; i++) {
          tmp.set(T[i * 3] - c.x, T[i * 3 + 1] - c.y, T[i * 3 + 2] - c.z);
          const e = ends[tmp.dot(a) < 0 ? 0 : 1];
          e[0].x += T[i * 3]; e[0].y += T[i * 3 + 1]; e[0].z += T[i * 3 + 2]; e[1]++; total++;
        }
      }
      const valid = ends.filter(([, n]) => n >= Math.max(8, total * 0.12)).map(([s, n]) => s.clone().multiplyScalar(1 / n));
      let Q;
      if (valid.length === 2) {
        Q = parallelField(P, c, valid[1].clone().sub(valid[0]).normalize(), axes[1], flat);
        stat[flat ? 'flat' : 'parallel']++;
      } else if (valid.length === 1) {
        const E = valid[0];
        let R = 0;
        for (let i = 0; i < P.length / 3; i++) R += tmp.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).distanceTo(E);
        Q = fanField(P, E, axes[2], R / (P.length / 3)); stat.fan++;
      } else {
        Q = parallelField(P, c, a, axes[1], flat); stat.pca++;
      }
      setQ(b, Q);
    }
    tendons.forEach((t, k) => {
      const P = TP[k];
      const c = centroid(P);
      const { axes, vals } = pca(P, c);
      const ax = bellyC && c.distanceTo(bellyC) > 0.01 ? c.clone().sub(bellyC).normalize() : axes[0];
      setQ(t, parallelField(P, c, ax, axes[1], vals[2] / Math.max(vals[1], 1e-12) < 0.25));
      stat.tendon++;
    });
  }
  return stat;
}

// ---------------- shader ----------------
const NOISE = /* glsl */`
// Simplex 3D (Ashima Arts / Stefan Gustavson, MIT)
vec3 fb_mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 fb_mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 fb_perm(vec4 x){return fb_mod289(((x*34.0)+10.0)*x);}
vec4 fb_tis(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float fb_snoise(vec3 v, out vec3 grad){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=fb_mod289(i);
  vec4 p=fb_perm(fb_perm(fb_perm(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=fb_tis(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); vec4 m2=m*m; vec4 m4=m2*m2;
  vec4 px=vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3));
  vec4 t=m2*m*px;
  grad=105.0*(-8.0*(t.x*x0+t.y*x1+t.z*x2+t.w*x3)+m4.x*p0+m4.y*p1+m4.z*p2+m4.w*p3);
  return 105.0*dot(m4,px);
}
`;

/**
 * Wysokość włókien w metrach (H) i jasność (fiberShade). Fascykuły (~5 mm) z ciemnymi rowkami,
 * drobne włókna (~1.5 mm) wygaszane, gdy są mniejsze niż ~2 px (fwidth), żeby nie migotały.
 */
const FIBER_FN = /* glsl */`
varying vec3 vFiberQ;
uniform float fiberScale; uniform float fiberDrift; uniform float fiberDepth; uniform float fiberContrast;
float fiberShade; float fiberH; vec2 fiberDH;
// Gradient analityczny szumu * pochodne ekranowe współrzędnej (gładkie, liniowe w trójkącie) => bump bez „kropek” 2x2.
void fiberEval(){
  vec3 w = vFiberQ * fiberScale * vec3(1.0, 1.0, 0.07 * fiberDrift);
  vec3 wx = dFdx(w), wy = dFdy(w);
  float fw = length(abs(wx) + abs(wy));
  float aC = 1.0 - smoothstep(0.45, 1.1, fw);
  float aF = 1.0 - smoothstep(0.45, 1.1, fw * 3.1);
  vec3 gC, gF, gL;
  float nC = fb_snoise(w, gC);
  float sg = nC >= 0.0 ? 1.0 : -1.0;
  float r = 1.0 - abs(nC);
  float tt = clamp(r / 0.85, 0.0, 1.0);
  float ridge = tt * tt * (3.0 - 2.0 * tt);
  vec3 gR = -sg * gC * (6.0 * tt * (1.0 - tt) / 0.85);
  float nF = fb_snoise(w * 3.1 + 17.0, gF); gF *= 3.1;
  float nL = fb_snoise(w * 0.3 + 5.0, gL);
  vec3 gB; float nB = fb_snoise(w * vec3(0.4, 0.4, 0.25) + 11.0, gB); // jaśniejsze/ciemniejsze wiązki
  float h = (0.5 + (ridge - 0.5) * aC) * 0.75 + nF * 0.25 * aF;
  vec3 gH = (gR * aC * 0.75 + gF * 0.25 * aF) * fiberDepth;
  fiberH = h * fiberDepth;
  fiberDH = vec2(dot(gH, wx), dot(gH, wy));
#ifdef FIBER_TENDON
  fiberShade = 1.0 + fiberContrast * (0.6 * (ridge - 0.6) * aC + 0.4 * nF * aF) + 0.03 * nL;
#else
  fiberShade = 1.0 + fiberContrast * (0.9 * (ridge - 0.65) * aC + 0.35 * nF * aF + 0.22 * nB) + 0.08 * nL;
#endif
}
vec3 fiberPerturb(vec3 surf_pos, vec3 N, float faceDir){
  vec3 dpx = dFdx(surf_pos); vec3 dpy = dFdy(surf_pos);
  vec3 r1 = cross(dpy, N); vec3 r2 = cross(N, dpx);
  float det = dot(dpx, r1) * faceDir;
  vec3 grad = sign(det) * (fiberDH.x * r1 + fiberDH.y * r2);
  return normalize(abs(det) * N - grad);
}
`;

/** Uniformy włókien dla brzuśca albo ścięgna. */
export function fiberUniforms(tendon) {
  return {
    fiberScale: { value: tendon ? 330 : 190 },
    fiberDrift: { value: 1 },
    fiberDepth: { value: tendon ? 0.00025 : 0.0006 },
    fiberContrast: { value: tendon ? 0.18 : 0.65 },
  };
}

/**
 * Łatka shadera (wywoływana z onBeforeCompile materiału tkanki): atrybut fiberQ → pasma włókien
 * w kolorze, szorstkości i normalnej. Kolejność wstawek: po kodzie tkanki w tych samych miejscach.
 */
export function patchFibers(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 fiberQ; varying vec3 vFiberQ;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFiberQ = fiberQ;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\n' + NOISE + FIBER_FN)
    .replace('#include <color_fragment>', '#include <color_fragment>\nfiberEval();\ndiffuseColor.rgb *= clamp(fiberShade, 0.0, 1.6);')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (1.15 - 0.35 * (fiberH / fiberDepth)), 0.05, 1.0);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = fiberPerturb(-vViewPosition, normal, faceDirection);');
}
