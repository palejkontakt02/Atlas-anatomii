// Materiały tkanek bez tekstur (z prób spike/realism/materials i fibers):
// - przybliżone rozpraszanie podpowierzchniowe: światło „zawija” za terminator i prześwituje pod światło,
// - okluzja wypieczona w wierzchołkach (atrybut aAO): ciemniejsze, głębiej zabarwione szczeliny,
// - w brzuścu odległość od ścięgna (aTDist): jaśniejsze, różowawe przejście mięsień–ścięgno,
// - pory i chropowatość kości z szumu 3D, włókna mięśni i ścięgien (fibers.js) przy jakości 'high'.
// Każda siatka musi mieć aAO i aTDist (ensureTissueAttributes), inaczej WebGL podstawi 0 = czarno.
import * as THREE from 'three';
import { fiberUniforms, patchFibers } from './fibers.js';

const NOISE = /* glsl */`
float tsHash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float tsNoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(tsHash(i),tsHash(i+vec3(1,0,0)),f.x),mix(tsHash(i+vec3(0,1,0)),tsHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(tsHash(i+vec3(0,0,1)),tsHash(i+vec3(1,0,1)),f.x),mix(tsHash(i+vec3(0,1,1)),tsHash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float tsFbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*tsNoise(p); p*=2.03; a*=0.5; } return s; }
`;

// Paleta wzorowana na planszach atlasu Sobotty z 1914 r. (domena publiczna, archive.org: atlastextbookofh01sobouoft):
// mięsień ciepły, ceglasto-pomarańczowy (cień #b9502a, środek #e07f50, światło #f6b87c), ścięgna i powięzie kremowe (#f2e1b6 do #fef7d5).
const PRESETS = {
  muscle: {
    params: { roughness: 0.58, specularIntensity: 0.45, clearcoat: 0.1, clearcoatRoughness: 0.5, sheen: 0.25, sheenColor: '#eaa880', sheenRoughness: 0.55 },
    o: { wrap: 0.4, sss: '#cf4526', back: 0.2, ao: 0.95, aoColor: '#5e2414', shadowTint: '#f2e4d2', rim: '#d88a60', rimPow: 2.5, junction: 0.6 },
  },
  tendon: {
    params: { roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.3, sheen: 0.3, sheenColor: '#fff2d0', sheenRoughness: 0.4 },
    o: { wrap: 0.3, sss: '#e6c88c', back: 0.1, ao: 0.65, aoColor: '#b08e58', shadowTint: '#f4ead0', rim: '#c8a868', rimPow: 3 },
  },
  bone: {
    params: { roughness: 0.85, specularIntensity: 0.3 },
    o: { wrap: 0.18, sss: '#d0a878', ao: 0.7, aoColor: '#a08a60', shadowTint: '#f0e8d8', pores: { freq: 380, bump: 0.0006, rough: [0.6, 0.82], color: 0.05 } },
  },
  cartilage: {
    params: { roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.18 },
    o: { wrap: 0.5, sss: '#a8bcc8', back: 0.2, ao: 0.5, aoColor: '#909cac', shadowTint: '#d4dee8', rim: '#6a82a4', rimPow: 2.5 },
  },
  generic: {
    params: { roughness: 0.62 },
    o: { wrap: 0.2, sss: '#704840', ao: 0.6, aoColor: '#6a6060', shadowTint: '#ffffff' },
  },
};

/** Rodzaj materiału dla siatki atlasu. */
export function tissueKind(system, part, tissue = '') {
  if (/cartilage/.test(tissue)) return 'cartilage';
  if (system === 'bones') return 'bone';
  if (system === 'muscles') return part === 'tendon' ? 'tendon' : 'muscle';
  return 'generic';
}

/** Atrybuty okluzji z GLB (_AO, _TDIST → _ao, _tdist) pod nazwy shadera; brakujące wypełnia jedynkami. */
export function ensureTissueAttributes(geometry) {
  for (const [from, to] of [['_ao', 'aAO'], ['_tdist', 'aTDist']]) {
    if (geometry.getAttribute(to)) continue;
    const a = geometry.getAttribute(from);
    if (a) {
      geometry.setAttribute(to, a);
      geometry.deleteAttribute(from);
    } else {
      const n = geometry.getAttribute('position').count;
      geometry.setAttribute(to, new THREE.BufferAttribute(new Uint8Array(n).fill(255), 1, true));
    }
  }
}

/**
 * kind: 'muscle' | 'tendon' | 'bone' | 'cartilage' | 'generic'. Włókna (define FIBERS) tylko dla
 * mięśnia i ścięgna przy quality 'high'; przy 'low' też bez połysku (clearcoat, sheen).
 */
export function createTissueMaterial(kind, { color = '#cccccc', quality = 'high', extra = {} } = {}) {
  const preset = PRESETS[kind] || PRESETS.generic;
  const params = { ...preset.params };
  if (quality === 'low') { delete params.clearcoat; delete params.sheen; }
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, color, ...params, ...extra });
  const o = { back: 0, rim: '#000000', rimPow: 3, junction: 0, pores: null, ...preset.o };
  const fibers = quality === 'high' && (kind === 'muscle' || kind === 'tendon');
  m.defines = { ...(m.defines || {}) };
  if (fibers) m.defines.FIBERS = '';
  if (fibers && kind === 'tendon') m.defines.FIBER_TENDON = '';
  if (o.pores) m.defines.PORES = '';
  const u = {
    uWrap: { value: o.wrap }, uSSS: { value: new THREE.Color(o.sss) }, uBack: { value: o.back },
    uAO: { value: o.ao }, uAOCol: { value: new THREE.Color(o.aoColor) }, uJunction: { value: o.junction },
    uShadowTint: { value: new THREE.Color(o.shadowTint) }, uRim: { value: new THREE.Color(o.rim) }, uRimPow: { value: o.rimPow },
    uPoreFreq: { value: o.pores ? o.pores.freq : 0 }, uPoreBump: { value: o.pores ? o.pores.bump : 0 },
    uPoreRough: { value: new THREE.Vector2(...(o.pores ? o.pores.rough : [0, 0])) }, uPoreCol: { value: o.pores ? o.pores.color : 0 },
    ...(fibers ? fiberUniforms(kind === 'tendon') : {}),
  };
  m.userData.tissue = { kind, quality, uniforms: u };
  const key = `tissue:${kind}:${fibers ? 'f' : ''}`;
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    patchTissue(sh);
    if (fibers) patchFibers(sh);
  };
  return m;
}

function patchTissue(sh) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float aAO; attribute float aTDist;\nvarying float vAO; varying float vTDist; varying vec3 vObjPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vAO = aAO; vTDist = aTDist;');
  const direct = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
    'vec3 irradiance = dotNL * directLight.color;',
    `vec3 irradiance = dotNL * directLight.color;
     {
       float ndl = dot( geometryNormal, directLight.direction );
       float w = saturate( ( ndl + uWrap ) / ( 1.0 + uWrap ) );
       reflectedLight.directDiffuse += max( w - dotNL, 0.0 ) * directLight.color * uSSS * material.diffuseContribution * RECIPROCAL_PI;
       float bt = pow( saturate( dot( geometryViewDir, -normalize( directLight.direction + geometryNormal * 0.4 ) ) ), 3.0 );
       reflectedLight.directDiffuse += bt * uBack * directLight.color * uSSS * material.diffuseContribution;
     }`);
  if (direct === THREE.ShaderChunk.lights_physical_pars_fragment) throw new Error('tissue: lights_physical_pars_fragment changed');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
uniform float uWrap; uniform vec3 uSSS; uniform float uBack; uniform float uAO; uniform vec3 uAOCol; uniform float uJunction;
uniform vec3 uShadowTint; uniform vec3 uRim; uniform float uRimPow;
uniform float uPoreFreq; uniform float uPoreBump; uniform vec2 uPoreRough; uniform float uPoreCol;
varying float vAO; varying float vTDist; varying vec3 vObjPos;
float tsCav;
${NOISE}`)
    .replace('#include <lights_physical_pars_fragment>', direct)
    .replace('#include <color_fragment>', `#include <color_fragment>
  tsCav = smoothstep( 0.05, 0.75, 1.0 - vAO );
  diffuseColor.rgb *= mix( vec3( 1.0 ), uAOCol, tsCav * uAO );
  // przy ścięgnie brzusiec jaśnieje i bieleje (przejście mięsień–ścięgno)
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 0.5 + vec3( 0.47, 0.42, 0.30 ), uJunction * ( 1.0 - smoothstep( 0.0, 1.0, vTDist ) ) );
  float tsH = 0.5, tsFade = 0.0;
#ifdef PORES
  {
    vec3 q = vObjPos * uPoreFreq;
    tsFade = 1.0 - smoothstep( 0.3, 1.2, length( fwidth( q ) ) );
    tsH = mix( 0.5, tsFbm( q ), tsFade );
    float spot = smoothstep( 0.55, 0.8, tsNoise( vObjPos * uPoreFreq * 0.11 ) );
    diffuseColor.rgb *= 1.0 - uPoreCol * ( 0.6 * ( 0.5 - tsH ) + 0.35 * spot * tsFade );
    // kość sucha: kość słoniowa z łagodnymi, dużymi plamami cieplejszego tonu; w zagłębieniach żółknie
    float mot = tsFbm( vObjPos * 21.0 );
    diffuseColor.rgb *= mix( vec3( 0.90, 0.85, 0.74 ), vec3( 1.05, 1.03, 0.99 ), smoothstep( 0.25, 0.7, mot ) );
    diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.93, 0.84, 0.66 ), tsCav * 0.6 );
  }
#endif`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
#ifdef PORES
  roughnessFactor = clamp( mix( uPoreRough.x, uPoreRough.y, tsH ), 0.04, 1.0 );
#endif`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifdef PORES
  if ( tsFade > 0.0 ) {
    vec3 dpx = dFdx( -vViewPosition ), dpy = dFdy( -vViewPosition );
    float hx = dFdx( tsH ), hy = dFdy( tsH );
    vec3 r1 = cross( dpy, normal ), r2 = cross( normal, dpx );
    float det = dot( dpx, r1 ) * faceDirection;
    vec3 grad = sign( det ) * ( hx * r1 + hy * r2 );
    normal = normalize( abs( det ) * normal - grad * uPoreBump );
  }
#endif`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.indirectDiffuse *= uShadowTint * mix( 1.0, vAO, uAO );
  reflectedLight.indirectSpecular *= mix( 1.0, vAO * vAO, uAO );
  reflectedLight.directDiffuse *= mix( 1.0, 0.55 + 0.45 * vAO, uAO );
  { float fr = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), uRimPow );
    reflectedLight.indirectDiffuse += fr * uRim * diffuseColor.rgb * vAO; }`);
}
