"""Dopasowuje skany kości BoneHub (Visible Human, CC BY 4.0) do kości atlasu i zapisuje gotowe siatki.

  python3 scripts/bones/fit_all.py <atlas-prefix> <katalog STL> <katalog wyjściowy>

STL pobierane są do <katalog STL> z Hugging Face (BoneHub/visible-human-3d-models, osoba 01_Male).
Kości, których skan nie rozdziela tak jak atlas (paliczki, mostek, czaszka), zostają z atlasu.
Dopasowanie odrzucane, gdy średnia odległość powierzchni przekracza próg albo kość trzeba by mocno rozciągnąć.
"""
import json
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from register import load_atlas, register  # noqa: E402

BASE = 'https://huggingface.co/datasets/BoneHub/visible-human-3d-models/resolve/main/visible_human_3d_models/CT/Mesh/01_Male'
ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth']
SIDED = {
    'femur': ('LOWER_EXTREMITY', 'FEMUR'), 'tibia': ('LOWER_EXTREMITY', 'TIBIA'), 'fibula': ('LOWER_EXTREMITY', 'FIBULA'),
    'patella': ('LOWER_EXTREMITY', 'PATELLA'), 'hip_bone': ('LOWER_EXTREMITY', 'HIP'),
    'humerus': ('UPPER_EXTREMITY', 'HUMERUS'), 'radius': ('UPPER_EXTREMITY', 'RADIUS'), 'ulna': ('UPPER_EXTREMITY', 'ULNA'),
    'scapula': ('UPPER_EXTREMITY', 'SCAPULA'), 'clavicle': ('UPPER_EXTREMITY', 'CLAVICLE'),
    'calcaneus': ('FOOT', 'CALCANEUS'), 'cuboid_bone': ('FOOT', 'CUBOID'), 'navicular_bone': ('FOOT', 'NAVICULAR'), 'talus': ('FOOT', 'TALUS'),
    'intermediate_cuneiform_bone': ('FOOT', 'INTERMEDIATE_CUNEIFORM'), 'lateral_cuneiform_bone': ('FOOT', 'LATERAL_CUNEIFORM'),
    'medial_cuneiform_bone': ('FOOT', 'MEDIAL_CUNEIFORM'),
    'capitate_bone': ('HAND', 'CAPITATE'), 'hamate_bone': ('HAND', 'HAMATE'), 'lunate_bone': ('HAND', 'LUNATE'), 'pisiform_bone': ('HAND', 'PISIFORM'),
    'scaphoid_bone': ('HAND', 'SCAPHOID'), 'trapezium_bone': ('HAND', 'TRAPEZIUM'), 'trapezoid_bone': ('HAND', 'TRAPEZOID'),
    'triquetrum_bone': ('HAND', 'TRIQUETRUM'),
}
for i in range(5):
    SIDED[f'{ORD[i]}_metatarsal_bone'] = ('FOOT', f'METATARSAL_{i + 1}')
    SIDED[f'{ORD[i]}_metacarpal_bone'] = ('HAND', f'METACARPAL_{i + 1}')
# Kości ramienia i przedramienia zostają z atlasu: po dopasowaniu końce stawowe skanu rozmijały się
# z chrząstkami łokcia (inna budowa i ustawienie przedramienia u osoby ze skanu).
for _skip in ('humerus', 'radius', 'ulna'):
    del SIDED[_skip]
SPINE = {'atlas_c1': 'VERTEBRA_C1', 'axis_c2': 'VERTEBRA_C2', 'sacrum': 'SACRUM'}
for n in range(3, 8):
    SPINE[f'vertebra_c{n}'] = f'VERTEBRA_C{n}'
for n in range(1, 13):
    SPINE[f'vertebra_t{n}'] = f'VERTEBRA_T{n}'
for n in range(1, 6):
    SPINE[f'vertebra_l{n}'] = f'VERTEBRA_L{n}'


def source_of(name):
    """Nazwa siatki atlasu → ścieżka STL w zbiorze albo None."""
    base, _, side = name.partition('__')
    word = {'l': 'LEFT', 'r': 'RIGHT'}.get(side)
    if base in SPINE and not side:
        return f'SPINAL_COLUMN/{SPINE[base]}.stl'
    if word and base in SIDED:
        folder, bone = SIDED[base]
        return f'{folder}_{word}/{bone}_{word}.stl'
    if word and base.endswith('_rib') and base[:-4] in ORD:
        return f'THORAX/RIB_{ORD.index(base[:-4]) + 1}_{word}.stl'
    return None


def surface_area(v, f):
    return float(np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1).sum() / 2)


def main(prefix, stl_dir, out_dir, max_err_mm=4.5, max_stretch=1.45):
    atlas = load_atlas(prefix)
    os.makedirs(stl_dir, exist_ok=True)
    os.makedirs(out_dir, exist_ok=True)
    report = {}
    for name in sorted(atlas):
        rel = source_of(name)
        if not rel:
            continue
        stl = os.path.join(stl_dir, rel.replace('/', '__'))
        if not os.path.exists(stl):
            r = subprocess.run(['curl', '-s', '-L', '-m', '600', '-o', stl + '.part', '-w', '%{http_code}', f'{BASE}/{rel}'], capture_output=True, text=True)
            if r.stdout.strip() != '200':
                report[name] = {'source': rel, 'used': False, 'why': f'pobieranie: {r.stdout.strip()}'}
                print(name, report[name], flush=True)
                continue
            os.replace(stl + '.part', stl)
        tv, tf = atlas[name]
        tris = int(np.clip(surface_area(tv, tf) * 350_000, 3000, 24000))
        try:
            v, f, info = register(stl, (tv, tf), tris=tris)
        except Exception as e:  # uszkodzony plik albo zdegenerowana siatka: kość zostaje z atlasu
            report[name] = {'source': rel, 'used': False, 'why': f'błąd: {e}'}
            print(name, report[name], flush=True)
            continue
        size = float(np.linalg.norm(tv.max(0) - tv.min(0)))
        limit = min(max_err_mm, max(1.2, size * 1000 * 0.03))  # małe kości: próg względny, 3% przekątnej
        ok = info['err_mm'] <= limit and max(info['stretch']) <= max_stretch and min(info['stretch']) >= 1 / max_stretch
        info.update(source=rel, used=bool(ok), limit_mm=round(limit, 2), err_mm=float(info['err_mm']))
        if ok:
            v.astype('<f4').tofile(os.path.join(out_dir, name + '.pos'))
            f.astype('<u4').tofile(os.path.join(out_dir, name + '.idx'))
        report[name] = info
        print(name, info, flush=True)
    # Strona odrzucona, druga przyjęta: odbicie lustrzane przyjętej (atlas jest symetryczny względem x = 0).
    from scipy.spatial import cKDTree
    for name, info in report.items():
        base, _, side = name.partition('__')
        other = f"{base}__{'l' if side == 'r' else 'r'}"
        if info.get('used') or not side or not report.get(other, {}).get('used') or report[other].get('mirrored'):
            continue
        v = np.fromfile(os.path.join(out_dir, other + '.pos'), dtype='<f4').reshape(-1, 3) * np.array([-1, 1, 1], dtype='<f4')
        f = np.fromfile(os.path.join(out_dir, other + '.idx'), dtype='<u4').reshape(-1, 3)[:, ::-1]
        tv, _ = atlas[name]
        err = float((cKDTree(v).query(tv)[0].mean() + cKDTree(tv).query(v)[0].mean()) / 2 * 1000)  # zgrubnie, po wierzchołkach
        if err <= 6.0:
            v.astype('<f4').tofile(os.path.join(out_dir, name + '.pos'))
            np.ascontiguousarray(f).astype('<u4').tofile(os.path.join(out_dir, name + '.idx'))
            info.update(used=True, mirrored=other, err_mm=round(err, 2), tris=int(len(f)))
            print(name, 'odbicie', other, round(err, 2), flush=True)
    json.dump(report, open(os.path.join(out_dir, 'report.json'), 'w'), indent=1)
    used = [r for r in report.values() if r.get('used')]
    print(f'dopasowane {len(used)} z {len(report)}; trójkątów {sum(r["tris"] for r in used)}; średni błąd {np.mean([r["err_mm"] for r in used]):.2f} mm')


if __name__ == '__main__':
    main(*sys.argv[1:4])
