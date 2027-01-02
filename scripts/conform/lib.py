"""Wspólne narzędzia: wczytanie zrzutu warstwy, próbkowanie powierzchni kości, odległości."""
import json
import re

import numpy as np
from scipy.spatial import cKDTree

BONE = re.compile(r'^bones?(-\d+)?$')


class Layer:
    def __init__(self, prefix):
        self.prefix = prefix
        self.parts = json.load(open(prefix + '.json'))
        self.pos = np.fromfile(prefix + '.pos', dtype='<f4').reshape(-1, 3).astype(np.float64)
        self.idx = np.fromfile(prefix + '.idx', dtype='<u4').reshape(-1, 3).astype(np.int64)

    def verts(self, p):
        return slice(p['vOff'], p['vOff'] + p['vCount'])

    def tris(self, p):
        return self.idx[p['tOff']:p['tOff'] + p['tCount']]

    def save(self, prefix):
        self.pos.astype('<f4').tofile(prefix + '.pos')


def sample_surface(v, f, spacing, rng):
    """Punkty na powierzchni w średnim odstępie `spacing` (m) oraz wierzchołki."""
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    n = int(area.sum() / (spacing * spacing))
    if n == 0 or area.sum() == 0:
        return v.copy()
    pick = rng.choice(len(f), n, p=area / area.sum())
    u, w = rng.random(n), rng.random(n)
    flip = u + w > 1
    u[flip], w[flip] = 1 - u[flip], 1 - w[flip]
    return np.vstack([v, a[pick] + u[:, None] * (b[pick] - a[pick]) + w[:, None] * (c[pick] - a[pick])])


def bone_cloud(layer, spacing=0.0006, seed=0):
    """Chmura punktów powierzchni samych kości (bez chrząstek i zębów) i numer części dla każdego punktu."""
    rng = np.random.default_rng(seed)
    pts, owner = [], []
    for k, p in enumerate(layer.parts):
        if not BONE.match(p['material']):
            continue
        s = sample_surface(layer.pos[layer.verts(p)], layer.tris(p), spacing, rng)
        pts.append(s)
        owner.append(np.full(len(s), k))
    return np.vstack(pts), np.concatenate(owner)
