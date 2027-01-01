"""Dopasowanie skanu kości (STL, mm) do kości atlasu o tej samej nazwie.

Skan pochodzi od innej osoby i leży w innym układzie, więc każdą kość osobno: upraszczamy siatkę,
ustawiamy wstępnie osiami głównymi (wszystkie obroty właściwe), potem ICP: najpierw podobieństwo,
na końcu przekształcenie afiniczne, żeby końce stawowe trafiły tam, gdzie w atlasie (mięśnie i więzadła
atlasu są do nich przyczepione). Wynik: wierzchołki w układzie atlasu i trójkąty.
"""
import itertools
import json
import sys

import numpy as np
import fast_simplification
import trimesh
from scipy.spatial import cKDTree


def load_atlas(prefix):
    index = json.load(open(prefix + '.json'))
    pos = np.fromfile(prefix + '.bin', dtype='<f4').reshape(-1, 3)
    idx = np.fromfile(prefix + '.idx', dtype='<u4').reshape(-1, 3)
    return {e['name']: (pos[e['offset']:e['offset'] + e['count']].astype(float), idx[e['triOffset']:e['triOffset'] + e['triCount']].astype(np.int64)) for e in index}


def sample_surface(v, f, n, rng):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    pick = rng.choice(len(f), n, p=area / area.sum())
    u, w = rng.random(n), rng.random(n)
    flip = u + w > 1
    u[flip], w[flip] = 1 - u[flip], 1 - w[flip]
    return a[pick] + u[:, None] * (b[pick] - a[pick]) + w[:, None] * (c[pick] - a[pick])


def fit(src, dst, affine):
    """Przekształcenie src → dst metodą najmniejszych kwadratów: podobieństwo albo afiniczne."""
    cs, cd = src.mean(0), dst.mean(0)
    x, y = src - cs, dst - cd
    if affine:
        a = np.linalg.lstsq(x, y, rcond=None)[0].T
    else:
        u, s, vt = np.linalg.svd(y.T @ x)
        d = np.diag([1, 1, np.sign(np.linalg.det(u @ vt))])
        a = (u @ d @ vt) * (np.trace(np.diag(s) @ d) / (x ** 2).sum())
    return a, cd - a @ cs


def icp(s_pts, t_pts, a, t, iters, affine, trim=0.9):
    tree_t = cKDTree(t_pts)
    err = None
    for _ in range(iters):
        cur = s_pts @ a.T + t
        d1, i1 = tree_t.query(cur)
        d2, i2 = cKDTree(cur).query(t_pts)
        k1, k2 = d1 <= np.quantile(d1, trim), d2 <= np.quantile(d2, trim)
        a, t = fit(np.vstack([s_pts[k1], s_pts[i2[k2]]]), np.vstack([t_pts[i1[k1]], t_pts[k2]]), affine)
        err = (d1.mean() + d2.mean()) / 2
    return a, t, err


def register(stl, target, tris=20000, seed=0):
    rng = np.random.default_rng(seed)
    mesh = trimesh.load(stl, process=True)
    v, f = np.asarray(mesh.vertices, float) / 1000.0, np.asarray(mesh.faces)
    if len(f) > tris:
        v, f = fast_simplification.simplify(v.astype(np.float32), f.astype(np.int32), target_count=tris, agg=5)
        v = v.astype(float)
    tv, tf = target
    s_pts, t_pts = sample_surface(v, f, 4000, rng), sample_surface(tv, tf, 4000, rng)
    cs, ct = s_pts.mean(0), t_pts.mean(0)
    es, us = np.linalg.eigh(np.cov((s_pts - cs).T))
    et, ut = np.linalg.eigh(np.cov((t_pts - ct).T))
    scale = np.sqrt(et.sum() / es.sum())
    best = None
    for perm in itertools.permutations(range(3)):
        for signs in itertools.product((1, -1), repeat=3):
            r = ut @ np.diag(signs) @ us[:, list(perm)].T
            if np.linalg.det(r) < 0:
                continue
            a0 = r * scale
            a, t, err = icp(s_pts[::4], t_pts[::4], a0, ct - a0 @ cs, 12, False)
            if best is None or err < best[2]:
                best = (a, t, err)
    a, t, _ = icp(s_pts, t_pts, best[0], best[1], 25, False)
    sim_scale = np.cbrt(np.linalg.det(a))
    a, t, err = icp(s_pts, t_pts, a, t, 25, True)
    stretch = np.linalg.svd(a, compute_uv=False) / sim_scale
    return v @ a.T + t, f, {'err_mm': round(err * 1000, 2), 'scale': round(float(sim_scale), 3), 'stretch': [round(float(x), 3) for x in stretch], 'tris': int(len(f))}


if __name__ == '__main__':
    atlas = load_atlas(sys.argv[1])
    out_v, out_f, info = register(sys.argv[2], atlas[sys.argv[3]])
    np.savez(sys.argv[4], v=out_v.astype(np.float32), f=out_f.astype(np.uint32))
    print(sys.argv[3], info)
