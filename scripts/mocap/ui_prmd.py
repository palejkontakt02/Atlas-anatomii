"""Średnie krzywe kątów z UI-PRMD (Vakanski i in. 2018, Data 3(1):2; licencja PDDL 1.0).

Wejście: katalog z plikami Vicon mNN_sNN_eNN_angles.txt i mNN_sNN_eNN_positions.txt (poprawne wykonania).
Wyjście: data/mocap/ui-prmd.json. Każda krzywa to średnia z osób (najpierw średnia z powtórzeń osoby), 21 punktów
czasu znormalizowanego 0..1, w stopniach, jako zmiana względem pozycji wyjściowej; sd = odchylenie między osobami.

Użycie: python3 scripts/mocap/ui_prmd.py <katalog z plikami> data/mocap/ui-prmd.json
"""
import glob, json, os, re, sys
import numpy as np

N = 21
MARKERS = ('LFHD RFHD LBHD RBHD C7 T10 CLAV STRN RBAK LSHO LUPA LELB LFRM LWRA LWRB LFIN RSHO RUPA RELB RFRM RWRA '
           'RWRB RFIN LASI RASI LPSI RPSI LTHI LKNE LTIB LANK LHEE LTOE RTHI RKNE RTIB RANK RHEE RTOE').split()
MI = {n: i for i, n in enumerate(MARKERS)}
# Kolumny kątów Vicon (trójki YXZ, pierwsza = płaszczyzna strzałkowa), numer stawu od 1; ustalone na danych przysiadu:
# 8/9 kręgosłup (klatka względem miednicy), 11/12 klatka w świecie, 14/15 miednica w świecie, 16/17 biodro L/P,
# 20/21 kolano L/P, 24/25 staw skokowy L/P.
J = {'spine': 8, 'thorax': 11, 'pelvis': 14, 'hipL': 16, 'hipR': 17, 'kneeL': 20, 'kneeR': 21, 'ankleL': 24, 'ankleR': 25}


def load(path, shape=None):
    try:
        a = np.loadtxt(path, delimiter=',')
    except Exception:
        return None
    return a.reshape(len(a), 39, 3) if shape else a


def rs(x):
    return np.interp(np.linspace(0, 1, N), np.linspace(0, 1, len(x)), x)


def ang(a, name):
    return a[:, 3 * (J[name] - 1)]


def between(u, v):
    c = np.sum(u * v, axis=1) / (np.linalg.norm(u, axis=1) * np.linalg.norm(v, axis=1))
    return np.degrees(np.arccos(np.clip(c, -1, 1)))


def squat(a, p):
    return {'knee': (ang(a, 'kneeL') + ang(a, 'kneeR')) / 2, 'hip': (ang(a, 'hipL') + ang(a, 'hipR')) / 2,
            'ankle': (ang(a, 'ankleL') + ang(a, 'ankleR')) / 2, 'trunk': ang(a, 'thorax'), 'lumbar': ang(a, 'spine'),
            'pelvisTilt': ang(a, 'pelvis')}


def lunge(a, p):
    mid = len(p) // 2
    front = 'L' if p[mid, MI['LTOE'], 0] > p[mid, MI['RTOE'], 0] else 'R'
    back = 'R' if front == 'L' else 'L'
    return {'kneeFront': ang(a, 'knee' + front), 'kneeBack': ang(a, 'knee' + back), 'hipFront': ang(a, 'hip' + front),
            'hipBack': ang(a, 'hip' + back), 'ankleFront': ang(a, 'ankle' + front), 'trunk': ang(a, 'thorax'),
            'lumbar': ang(a, 'spine')}


def side_lunge(a, p):
    side = 'L' if np.ptp(ang(a, 'kneeL')) > np.ptp(ang(a, 'kneeR')) else 'R'
    other = 'R' if side == 'L' else 'L'
    return {'kneeStep': ang(a, 'knee' + side), 'hipStep': ang(a, 'hip' + side), 'ankleStep': ang(a, 'ankle' + side),
            'kneeStay': ang(a, 'knee' + other), 'trunk': ang(a, 'thorax'), 'lumbar': ang(a, 'spine')}


def arm_raise(a, p):
    side = 'L' if np.ptp(p[:, MI['LELB'], 2]) > np.ptp(p[:, MI['RELB'], 2]) else 'R'
    arm = p[:, MI[side + 'ELB']] - p[:, MI[side + 'SHO']]
    fore = p[:, MI[side + 'WRA']] - p[:, MI[side + 'ELB']]
    down = np.tile([0.0, 0.0, -1.0], (len(p), 1))
    elev = between(arm, down)
    # płaszczyzna uniesienia: 0 = czołowa (odwodzenie), 90 = strzałkowa (zgięcie w przód); liczona przy uniesionym ramieniu
    out = (1 if side == 'L' else -1) * arm[:, 1]
    plane = np.degrees(np.arctan2(arm[:, 0], out))
    sh = p[:, MI['LSHO']] - p[:, MI['RSHO']]
    lean = np.degrees(np.arctan2(sh[:, 2], np.hypot(sh[:, 0], sh[:, 1]))) * (-1 if side == 'R' else 1)  # dodatnie = bark ćwiczący wyżej
    return {'elevation': elev, 'elbow': between(arm, fore), 'plane': plane, 'shoulderLineTilt': lean}


MOVES = {'m01': ('deep squat', squat), 'm03': ('inline lunge', lunge), 'm04': ('side lunge', side_lunge),
         'm07': ('standing shoulder abduction', arm_raise), 'm10': ('standing shoulder scaption', arm_raise)}
ABSOLUTE = {'plane'}  # bez odejmowania pozycji wyjściowej


def main(src, dst):
    result = {'source': 'UI-PRMD, Vicon, wykonania poprawne', 'license': 'PDDL 1.0', 'points': N, 'movements': {}}
    for m, (label, fn) in MOVES.items():
        per_subject = {}
        for f in sorted(glob.glob(os.path.join(src, f'{m}_s*_e*_angles.txt'))):
            a, p = load(f), load(f.replace('_angles', '_positions'), shape=True)
            if a is None or p is None or len(a) != len(p):
                continue
            s = re.search(r'_s(\d+)_', f).group(1)
            curves = {}
            for k, v in fn(a, p).items():
                v = rs(v)
                curves[k] = v if k in ABSOLUTE else v - v[0]
            per_subject.setdefault(s, []).append(curves)
        if not per_subject:
            continue
        keys = next(iter(per_subject.values()))[0].keys()
        means = {k: np.array([np.mean([t[k] for t in trials], axis=0) for trials in per_subject.values()]) for k in keys}
        result['movements'][m] = {
            'label': label, 'subjects': len(per_subject), 'trials': sum(len(t) for t in per_subject.values()),
            'curves': {k: {'mean': [round(float(x), 1) for x in v.mean(0)], 'sd': [round(float(x), 1) for x in v.std(0)]}
                       for k, v in means.items()},
        }
    with open(dst, 'w') as fh:
        json.dump(result, fh, indent=1)
    for m, d in result['movements'].items():
        print(m, d['label'], f"osób {d['subjects']}, powtórzeń {d['trials']}")
        for k, c in d['curves'].items():
            i = int(np.argmax(np.abs(c['mean'])))
            print(f"   {k:15s} szczyt {c['mean'][i]:7.1f} ± {c['sd'][i]:4.1f} przy t={i / (N - 1):.2f}, koniec {c['mean'][-1]:6.1f}")


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
