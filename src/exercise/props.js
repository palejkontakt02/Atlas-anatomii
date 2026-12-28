// Sprzęt w scenie ćwiczenia: sztanga, hantle, kettlebell, drążek, poręcze, ławki i skrzynie.
// Proste bryły w kolorach Fitowa (stal i czerń), ustawiane co klatkę względem punktów ciała.
import * as THREE from 'three';
import { contactWorld } from './pose.js';

const steel = () => new THREE.MeshStandardMaterial({ color: '#b9bcc0', metalness: 0.85, roughness: 0.32 });
const iron = () => new THREE.MeshStandardMaterial({ color: '#1b1c1e', metalness: 0.3, roughness: 0.6 });
const pad = () => new THREE.MeshStandardMaterial({ color: '#17181a', metalness: 0, roughness: 0.85 });
const frame = () => new THREE.MeshStandardMaterial({ color: '#3a3c40', metalness: 0.6, roughness: 0.5 });

/** Cylinder along local X. */
const rod = (r, len, material) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 20), material);
  m.rotation.z = Math.PI / 2;
  return m;
};

function barbell() {
  const g = new THREE.Group();
  g.add(rod(0.0125, 1.7, steel()));
  for (const s of [-1, 1]) {
    const sleeve = rod(0.022, 0.3, steel()); sleeve.position.x = s * 0.72; g.add(sleeve);
    const plate = rod(0.19, 0.035, iron()); plate.position.x = s * 0.62; g.add(plate);
    const small = rod(0.12, 0.025, iron()); small.position.x = s * 0.66; g.add(small);
  }
  return g;
}
function dumbbell() {
  const g = new THREE.Group();
  g.add(rod(0.013, 0.2, steel()));
  for (const s of [-1, 1]) { const h = rod(0.05, 0.06, iron()); h.position.x = s * 0.1; g.add(h); }
  return g;
}
function kettlebell() {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 16), iron()); ball.position.y = -0.13; g.add(ball);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 10, 24, Math.PI), iron()); handle.position.y = -0.045; g.add(handle);
  return g;
}

const X = new THREE.Vector3(1, 0, 0);
const a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion();

/** Punkt tułowia dla sztangi na barkach, z przodu albo na biodrach. */
function trunkAnchor(rig, at, target) {
  if (at === 'hips') {
    return contactWorld(rig, 'pelvisFront', target).add(a.set(0, 0, 0.03).applyQuaternion(rig.bones.pelvis.getWorldQuaternion(q)));
  }
  const local = at === 'front' ? a.set(0, -0.05, 0.13) : a.set(0, -0.015, -0.075);
  return target.copy(rig.J.c7).sub(rig.pivot.thorax).add(local).applyMatrix4(rig.bones.thorax.matrixWorld);
}

/**
 * Props for an exercise. Returns {group, update(rig), dispose()}; call update after every applyPose.
 * Static props (bench, box, bars) are placed from the pose at the first update.
 */
export function createProps(exercise, state) {
  const group = new THREE.Group();
  const dynamic = [];
  for (const item of exercise.equipment || []) {
    const sides = item.side ? [item.side] : ['l', 'r'];
    if (item.type === 'barbell' || item.type === 'bar') {
      const bar = item.type === 'bar' ? new THREE.Group().add(rod(0.014, item.length || 1.2, steel())) : barbell(); group.add(bar);
      dynamic.push((rig) => {
        const at = item.at || 'hands';
        if (at === 'hands') {
          contactWorld(rig, 'handl', a); contactWorld(rig, 'handr', b);
          bar.position.copy(a).add(b).multiplyScalar(0.5);
          const d = a.sub(b);
          if (d.lengthSq() > 1e-4) bar.quaternion.setFromUnitVectors(X, d.normalize());
        } else {
          trunkAnchor(rig, at, bar.position);
          rig.bones[at === 'hips' ? 'pelvis' : 'thorax'].getWorldQuaternion(bar.quaternion);
        }
      });
    } else if (item.type === 'dumbbells') {
      for (const s of sides) {
        const d = dumbbell(); group.add(d);
        dynamic.push((rig) => { // rękojeść w poprzek dłoni: chwyt wynika z obrotu przedramienia
          contactWorld(rig, `hand${s}`, d.position);
          rig.bones[`hand${s}`].getWorldQuaternion(d.quaternion);
        });
      }
    } else if (item.type === 'kettlebell') {
      const k = kettlebell(); group.add(k);
      dynamic.push((rig) => {
        if (item.side) contactWorld(rig, `hand${item.side}`, k.position);
        else k.position.copy(contactWorld(rig, 'handl', a)).add(contactWorld(rig, 'handr', b)).multiplyScalar(0.5);
      });
    }
  }

  let placed = false;
  function placeStatic(rig) {
    placed = true;
    if (state.support.type === 'hang') {
      contactWorld(rig, 'handl', a); contactWorld(rig, 'handr', b);
      const wide = Math.abs(a.x - b.x) + 0.5;
      const parallel = (exercise.equipment || []).some((e) => e.type === 'parallel_bars');
      if (parallel) {
        for (const p of [a, b]) {
          const bar = rod(0.02, 0.9, steel()); bar.rotation.set(0, Math.PI / 2, Math.PI / 2);
          bar.position.set(p.x, p.y - 0.03, p.z); group.add(bar);
          for (const dz of [-0.4, 0.4]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, p.y, 12), frame());
            post.position.set(p.x, p.y / 2 - 0.03, p.z + dz); group.add(post);
          }
        }
      } else {
        const bar = rod(0.016, wide + 0.5, steel());
        bar.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); group.add(bar);
        for (const sx of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, bar.position.y, 12), frame());
          post.position.set(bar.position.x + sx * (wide / 2 + 0.25), bar.position.y / 2, bar.position.z); group.add(post);
        }
      }
    }
    if ((exercise.equipment || []).some((e) => e.type === 'backrest')) {
      // oparcie albo ściana: płyta za plecami, wzdłuż linii krzyż → łopatki
      contactWorld(rig, 'sacrum', a);
      b.copy(contactWorld(rig, 'scapulal', new THREE.Vector3())).add(contactWorld(rig, 'scapular', new THREE.Vector3())).multiplyScalar(0.5);
      const along = b.clone().sub(a), len = along.length() + 0.42;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(0.34, len, 0.05), pad());
      slab.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
      const back = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.bones.thorax.getWorldQuaternion(q));
      slab.position.copy(a).addScaledVector(along.normalize(), len / 2 - 0.12).addScaledVector(back, 0.03);
      group.add(slab);
    }
    for (const pl of state.platforms) {
      if (pl.shape === 'none') continue;
      const box = new THREE.Box3();
      for (const n of pl.points) {
        contactWorld(rig, n, a);
        if (a.y - pl.height < 0.2) box.expandByPoint(a); // tylko punkty, które leżą na podwyższeniu albo tuż nad nim
      }
      if (box.isEmpty()) continue;
      const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
      const w = Math.max(box.max.x - box.min.x + 0.16, 0.32), d = Math.max(box.max.z - box.min.z + 0.16, 0.32);
      const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), pad());
      top.position.set(cx, pl.height - 0.03, cz); group.add(top);
      const base = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w - 0.1, 0.2), Math.max(pl.height - 0.06, 0.01), Math.max(d - 0.1, 0.2)), frame());
      base.position.set(cx, (pl.height - 0.06) / 2, cz); group.add(base);
    }
  }

  return {
    group,
    update(rig) {
      if (!placed) placeStatic(rig);
      for (const f of dynamic) f(rig);
    },
    dispose() {
      group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      group.removeFromParent();
    },
  };
}
