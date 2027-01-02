"""Generator styków: dopasowuje tkanki miękkie do kości, żeby na połączeniach nie było odstępów.

  python3 scripts/conform/conform.py <kości przed podmianą> <kości> <katalog wyjścia> <warstwa> [...]

Dwa kroki, oba liczone per wierzchołek:

1. Podążanie za kością. Tam, gdzie kość została wymieniona na skan, jej powierzchnia przesunęła się o milimetry.
   Każdy punkt starej powierzchni dostaje przesunięcie do najbliższego punktu nowej powierzchni tej samej kości;
   chrząstki, więzadła, torebki, ścięgna i brzuśce leżące przy kości przesuwają się razem z nią (pełna waga do 4 mm,
   zanik do 20 mm), więc zachowują dawną grubość i ułożenie względem kości.
2. Domykanie styków. Jeśli fragment struktury leży przy kości, ale jej nie dotyka (lokalny odstęp do 5 mm),
   cały fragment przesuwa się do kości o ten odstęp i zostaje tuż nad jej powierzchnią (0,4 mm). Przesunięcie jest wspólne
   dla sąsiedztwa, więc struktura nie spłaszcza się na kości; dalej od styku zanika.

Wynik: <katalog>/<warstwa>.pos (pozycje w układzie świata) i raport odstępów przed i po.
"""
import json
import os
import sys

import numpy as np
from scipy.spatial import cKDTree

from lib import BONE, Layer, bone_cloud, sample_surface

FOLLOW_FULL, FOLLOW_END = 0.004, 0.020
EMBED = -0.0004  # struktura zostaje tuż nad powierzchnią: zagłębiona migotała i wyglądała na porwaną
RADIUS = 0.006  # sąsiedztwo, w którym liczony jest lokalny odstęp
# największy odstęp uznawany za błąd styku (większy to osobna struktura, a nie szczelina)
MAX_GAP = {'ligament': 0.003, 'tendon': 0.003, 'articular capsule': 0.003, 'cartilage': 0.0, 'belly': 0.002}
SMOOTH_ITERS, SMOOTH_K = 5, 14  # wygładzanie pola przesunięć w obrębie części: sąsiedzi przesuwają się razem
SKIP = ('fascia', 'bursa', 'fat', 'suture', 'teeth', 'teeth-roots', 'dentine')


def kind_of(material, layer_name):
    k = material.rstrip('-0123456789')
    if BONE.match(material) or k in SKIP:
        return None
    if k in MAX_GAP:
        return k
    return 'belly' if layer_name == 'muscles' else None


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return 1 - t * t * (3 - 2 * t)


def follow_field(old, new):
    """Przesunięcia punktów starej powierzchni kości wymienionych na skan: (punkty, wektory)."""
    rng = np.random.default_rng(1)
    new_by_node = {}
    for p in new.parts:
        if BONE.match(p['material']):
            new_by_node.setdefault(p['node'], []).append(p)
    pts, vec = [], []
    old_by_node = {}
    for p in old.parts:
        if BONE.match(p['material']):
            old_by_node.setdefault(p['node'], []).append(p)
    for node, parts in old_by_node.items():
        fresh = new_by_node.get(node, [])
        if sum(p['vCount'] for p in parts) == sum(p['vCount'] for p in fresh):
            continue  # kość bez zmian
        o = np.vstack([sample_surface(old.pos[old.verts(p)], old.tris(p), 0.001, rng) for p in parts])
        n = np.vstack([sample_surface(new.pos[new.verts(p)], new.tris(p), 0.0005, rng) for p in fresh])
        pts.append(o)
        vec.append(n[cKDTree(n).query(o)[1]] - o)
    return np.vstack(pts), np.vstack(vec)


def local_gap(tree_part, d, pos):
    """Najmniejsza odległość do kości w sąsiedztwie każdego wierzchołka tej samej części."""
    k = min(24, len(pos))
    dist, nb = tree_part.query(pos, k=k, distance_upper_bound=RADIUS)
    nb = np.where(np.isfinite(dist), nb, 0)
    return np.where(np.isfinite(dist), d[nb], np.inf).min(axis=1) if k > 1 else d


def report_gaps(layers, tree_bone):
    out = {}
    for name, layer in layers.items():
        for p in layer.parts:
            kind = kind_of(p['material'], name)
            if not kind or p['vCount'] < 4:
                continue
            pos = layer.pos[layer.verts(p)]
            d = tree_bone.query(pos)[0]
            near = d < 0.008
            if not near.any():
                continue
            g = local_gap(cKDTree(pos), d, pos)[near]
            r = out.setdefault(kind, [0, 0, 0.0])
            r[0] += int(near.sum())
            r[1] += int((g > 0.001).sum())
            r[2] += float(g[g > 0.001].sum())
    return {k: {'wierzchołki_przy_kości': v[0], 'z_odstępem_ponad_1mm': v[1], 'procent': round(100 * v[1] / v[0], 1),
                'średni_odstęp_mm': round(1000 * v[2] / max(v[1], 1), 2)} for k, v in out.items()}


def main(old_prefix, bone_prefix, out_dir, *layer_prefixes):
    old, bones = Layer(old_prefix), Layer(bone_prefix)
    layers = {os.path.basename(p): Layer(p) for p in layer_prefixes}
    layers['bones'] = bones  # chrząstki stawowe siedzą w warstwie kości
    os.makedirs(out_dir, exist_ok=True)

    cloud, _ = bone_cloud(bones)
    tree_bone = cKDTree(cloud)
    before = report_gaps(layers, tree_bone)

    f_pts, f_vec = follow_field(old, bones)
    tree_f = cKDTree(f_pts)
    moved = {'follow': 0, 'close': 0}
    # najpierw warstwa kości (chrząstki idą za kością), potem reszta: więzadła i ścięgna domykają się także
    # do chrząstek (krążki międzykręgowe, chrząstki żebrowe), nie tylko do kości
    order = ['bones'] + [n for n in layers if n != 'bones']
    target_cloud, target_tree = cloud, tree_bone
    for name in order:
        layer = layers[name]
        if name != 'bones' and target_cloud is cloud:
            rng = np.random.default_rng(2)
            extra = [sample_surface(bones.pos[bones.verts(p)], bones.tris(p), 0.0008, rng) for p in bones.parts if p['material'].startswith('cartilage') and p['tCount']]
            target_cloud = np.vstack([cloud] + extra)
            target_tree = cKDTree(target_cloud)
        for p in layer.parts:
            kind = kind_of(p['material'], name)
            if not kind or p['vCount'] < 4:
                continue
            sl = layer.verts(p)
            pos = layer.pos[sl]
            tree_part = cKDTree(pos)
            disp = np.zeros_like(pos)
            # 1. podążanie za wymienioną kością
            dist, j = tree_f.query(pos, k=6, distance_upper_bound=FOLLOW_END)
            ok = np.isfinite(dist[:, 0])
            if ok.any():
                w = smooth(dist[ok, 0], FOLLOW_FULL, FOLLOW_END)
                jj = np.where(np.isfinite(dist[ok]), j[ok], j[ok][:, :1])
                disp[ok] = w[:, None] * f_vec[jj].mean(axis=1)
                moved['follow'] += int((w > 0.01).sum())
            # 2. domykanie styku (liczone po kroku 1)
            cur = pos + disp
            d, q = target_tree.query(cur)
            g = local_gap(cKDTree(cur), d, cur)
            act = (g > 0.00025) & (g <= MAX_GAP[kind]) & (d > 1e-9)
            if act.any():
                w = smooth(d[act] - g[act], 0.002, 0.008)
                step = (g[act] + EMBED) * w
                disp[act] += ((target_cloud[q[act]] - cur[act]) / d[act, None]) * step[:, None]
                moved['close'] += int((w > 0.01).sum())
            # 3. wygładzenie pola przesunięć: bez tego sąsiednie wierzchołki ciągnięte do różnych punktów kości rwą siatkę
            if np.abs(disp).max() > 1e-6:
                k = min(SMOOTH_K, len(pos))
                nb = tree_part.query(pos, k=k)[1].reshape(len(pos), -1)
                for _ in range(SMOOTH_ITERS):
                    disp = disp[nb].mean(axis=1)
                pos = pos + disp
            layer.pos[sl] = pos
    after = report_gaps(layers, tree_bone)
    for name, layer in layers.items():
        layer.save(os.path.join(out_dir, name))
    json.dump({'przed': before, 'po': after, 'przesunięte': moved}, open(os.path.join(out_dir, 'report.json'), 'w'), ensure_ascii=False, indent=1)
    print('przesunięte wierzchołki:', moved)
    for k in before:
        print(f"{k:18s} przed: {before[k]['procent']:5.1f}% ({before[k]['średni_odstęp_mm']} mm)   po: {after[k]['procent']:5.1f}% ({after[k]['średni_odstęp_mm']} mm)")


if __name__ == '__main__':
    main(*sys.argv[1:])
