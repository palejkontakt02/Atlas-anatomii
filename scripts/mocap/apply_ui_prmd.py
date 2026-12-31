"""Wpisuje zmierzone krzywe UI-PRMD (data/mocap/ui-prmd.json) do plików ćwiczeń.

Przysiad dostaje pełne zmierzone krzywe (kolano, staw skokowy, pochylenie tułowia, zgięcie lędźwiowe).
Wznosy ramion zachowują zakres z opisu techniki, a z pomiaru biorą przebieg w czasie (kształt krzywej).
Użycie: python3 scripts/mocap/apply_ui_prmd.py
"""
import json

M = json.load(open('data/mocap/ui-prmd.json'))['movements']
CITE = {'id': 'vakanski2018',
        'cite': 'Vakanski A, Jun HP, Paul D, Baker R. A Data Set of Human Body Movements for Physical Rehabilitation '
                'Exercises. Data 2018;3(1):2. Zbiór UI-PRMD, pomiar Vicon, 10 osób.',
        'url': 'https://doi.org/10.3390/data3010002'}


def detrend(c):
    """Pozycja końcowa = wyjściowa: odejmuje liniowy dryf między początkiem a końcem powtórzenia."""
    n = len(c) - 1
    return [v - c[-1] * i / n for i, v in enumerate(c)]


def keys(curve, t0, t_peak0, t_peak1, t1, scale=1.0, offset=0.0):
    """Pół powtórzenia do t_peak0, postój do t_peak1, powrót do t1; przed t0 i po t1 pozycja wyjściowa."""
    c = detrend(curve)
    n = len(c) - 1
    half = n // 2
    out = [[0, round(offset + scale * c[0], 1)]]
    for i in range(0, half + 1, 2):
        out.append([round(t0 + (t_peak0 - t0) * i / half, 3), round(offset + scale * c[i], 1)])
    for i in range(half, n + 1, 2):
        out.append([round(t_peak1 + (t1 - t_peak1) * (i - half) / (n - half), 3), round(offset + scale * c[i], 1)])
    out.append([1, round(offset + scale * c[-1], 1)])
    return out


def save(ex, d):
    if not any(s['id'] == CITE['id'] for s in d['sources']):
        d['sources'].append(CITE)
    d['anglesSources'] = sorted(set(d.get('anglesSources', []) + [CITE['id']]))
    json.dump(d, open(f'data/exercises/{ex}.json', 'w'), ensure_ascii=False, indent=1)
    open(f'data/exercises/{ex}.json', 'a').write('\n')


# ---- przysiad: m01 deep squat ----
d = json.load(open('data/exercises/przysiad.json'))
c = M['m01']['curves']
for name in ('knee', 'ankle', 'trunk', 'lumbar'):
    d['angles'][name] = keys(c[name]['mean'], 0.1, 0.5, 0.58, 0.9)
d['anglesNote'] = {
    'pl': 'Kolano, staw skokowy, pochylenie tułowia i zgięcie lędźwiowe to średnie krzywe z pomiaru Vicon 10 osób '
          '(UI-PRMD, głęboki przysiad): kolano 122° ± 13°, staw skokowy 30° ± 5°, tułów 32° ± 8°, klatka względem miednicy '
          '28° ± 15°. Kąt biodra silnik wylicza z tych czterech; w pomiarze wynosił 96° ± 14°. Krótki postój na dole dodany.',
    'en': 'Knee, ankle, trunk lean and lumbar flexion are mean curves from a Vicon measurement of 10 people (UI-PRMD, '
          'deep squat): knee 122° ± 13°, ankle 30° ± 5°, trunk 32° ± 8°, thorax relative to pelvis 28° ± 15°. The engine '
          'derives the hip angle from these four; the measured value was 96° ± 14°. A short pause at the bottom is added.'}
save('przysiad', d)

# ---- wznosy: kształt z pomiaru, zakres z opisu techniki ----
for ex, move, t in (('wznosy_bokiem', 'm07', (0.1, 0.5, 0.58, 0.9)), ('wznosy_w_plaszczyznie_lopatki', 'm10', (0.1, 0.45, 0.55, 0.9))):
    d = json.load(open(f'data/exercises/{ex}.json'))
    e = detrend(M[move]['curves']['elevation']['mean'])
    peak = max(e)
    shape = [v / peak for v in e]
    for name, curve in d['angles'].items():
        vals = [v for _, v in curve]
        lo, hi = vals[0], max(vals, key=lambda v: abs(v - vals[0]))
        if abs(hi - lo) < 1:
            continue
        d['angles'][name] = keys(shape, *t, scale=hi - lo, offset=lo)
    note = d.get('anglesNote') or {'pl': '', 'en': ''}
    add_pl = (f' Przebieg unoszenia w czasie według pomiaru Vicon 10 osób (UI-PRMD, {M[move]["label"]}); '
              'zakres ruchu według opisu techniki.')
    add_en = (f' Timing of the raise follows a Vicon measurement of 10 people (UI-PRMD, {M[move]["label"]}); '
              'the range follows the technique description.')
    if 'UI-PRMD' not in note['pl']:
        d['anglesNote'] = {'pl': (note['pl'] + add_pl).strip(), 'en': (note['en'] + add_en).strip()}
    save(ex, d)
print('zapisano: przysiad, wznosy_bokiem, wznosy_w_plaszczyznie_lopatki')
