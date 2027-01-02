"""Pomiar odstępów na stykach: ile struktur, które powinny dotykać kości, kończy się w powietrzu.

  python3 scripts/conform/measure.py <prefiks kości> <prefiks warstwy> [...]

Dla każdej części (ścięgno, więzadło, torebka, chrząstka) liczona jest najmniejsza odległość do powierzchni kości.
"""
import collections
import sys

import numpy as np
from scipy.spatial import cKDTree

from lib import BONE, Layer, bone_cloud

ATTACHING = ('tendon', 'ligament', 'articular capsule', 'cartilage')


def main(bone_prefix, *layers):
    bones = Layer(bone_prefix)
    cloud, _ = bone_cloud(bones)
    tree = cKDTree(cloud)
    for prefix in layers:
        layer = Layer(prefix)
        rows = collections.defaultdict(list)
        for p in layer.parts:
            kind = p['material'].rstrip('-0123456789')
            if BONE.match(p['material']) or p['vCount'] == 0:
                continue
            if layer is not None and kind not in ATTACHING:
                kind = 'mięsień (brzusiec)' if 'muscles' in prefix and kind not in ('fascia', 'bursa') else kind
            d = tree.query(layer.pos[layer.verts(p)])[0]
            rows[kind].append(d.min() * 1000)
        print(prefix.split('/')[-1])
        for kind, g in sorted(rows.items(), key=lambda kv: -len(kv[1])):
            g = np.array(g)
            print(f'  {kind:22s} części {len(g):4d}  odstęp >1 mm: {np.mean(g > 1) * 100:4.0f}%  >2 mm: {np.mean(g > 2) * 100:4.0f}%  >5 mm: {np.mean(g > 5) * 100:4.0f}%  mediana {np.median(g):.2f} mm')


if __name__ == '__main__':
    main(*sys.argv[1:])
