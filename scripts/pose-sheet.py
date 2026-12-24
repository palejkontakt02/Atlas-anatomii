#!/usr/bin/env python3
"""Arkusz póz ćwiczenia: ludzik z boku i z przodu w kolejnych chwilach ruchu (PNG).
  node scripts/pose-report.mjs data/exercises/<id>.json --json /tmp/p.json && python3 scripts/pose-sheet.py /tmp/p.json out.png
Lewa strona ciała czerwona, prawa niebieska, tułów i głowa białe. Szara linia: podłoga, żółta: ławka/drążek."""
import json, sys
from PIL import Image, ImageDraw

d = json.load(open(sys.argv[1]))
frames = d['frames']
if len(frames) > 9:
    step = (len(frames) - 1) / 8
    frames = [frames[round(i * step)] for i in range(9)]
W, H, S = 300, 300, 120  # komórka, piksele na metr
img = Image.new('RGB', (W * len(frames), H * 2 + 20), '#111')
dr = ImageDraw.Draw(img)
CHAINS = [
    (['pelvis', 'thorax', 'head', 'c_headTop'], '#f2f2f2'),
    (['thighl', 'shankl', 'footl', 'c_heell', 'c_toel'], '#ff5a4a'), (['thighr', 'shankr', 'footr', 'c_heelr', 'c_toer'], '#5aa9ff'),
    (['uarml', 'farml', 'handl', 'c_fingersl'], '#ff5a4a'), (['uarmr', 'farmr', 'handr', 'c_fingersr'], '#5aa9ff'),
    (['uarml', 'uarmr'], '#f2f2f2'), (['thighl', 'thighr'], '#f2f2f2'),
]
allp = [p for f in frames for p in f['joints'].values()]
cx = (min(p[0] for p in allp) + max(p[0] for p in allp)) / 2
cz = (min(p[2] for p in allp) + max(p[2] for p in allp)) / 2
ymax = max(p[1] for p in allp)
S = min(S, (H - 40) / max(ymax + 0.1, 0.5), (W - 20) / max(max(p[2] for p in allp) - min(p[2] for p in allp) + 0.1, max(p[0] for p in allp) - min(p[0] for p in allp) + 0.1))
for i, f in enumerate(frames):
    J = f['joints']
    for row, (ax, c0, title) in enumerate([(2, cz, 'bok (przód ciała w prawo)'), (0, cx, 'przód (lewa strona po prawej)')]):
        ox, oy = i * W + W / 2, row * H + H - 25
        P = lambda p: (ox + (p[ax] - c0) * S, oy - p[1] * S)
        dr.line([(i * W + 5, oy), (i * W + W - 5, oy)], fill='#555', width=1)
        hts = [d['support'].get('height')] + [p['height'] for p in d.get('platforms', [])]
        for ht in {h for h in hts if h}:
            dr.line([(i * W + 5, oy - ht * S), (i * W + W - 5, oy - ht * S)], fill='#a80', width=1)
        for names, col in CHAINS:
            dr.line([P(J[n]) for n in names], fill=col, width=3)
        hx, hy = P(J['head']); tx, ty = P(J['c_headTop'])
        r = 0.09 * S
        mx, my = (hx + tx) / 2, (hy + ty) / 2
        dr.ellipse([mx - r, my - r, mx + r, my + r], outline='#f2f2f2', width=2)
        fx, fy = P(J['c_forehead']); dr.ellipse([fx - 3, fy - 3, fx + 3, fy + 3], fill='#ffb340')
        if i == 0: dr.text((6, row * H + 4), title, fill='#888')
    dr.text((i * W + 6, H * 2 + 4), f"t={f['t']:.2f} {f['phase']}", fill='#ccc')
img.save(sys.argv[2])
print(sys.argv[2])
