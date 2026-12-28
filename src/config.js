export const SYSTEMS = [
  { key: 'bones', color: '#e8dcc4', label: { pl: 'Kości', en: 'Bones' } },
  { key: 'joints', color: '#b9c7cf', label: { pl: 'Stawy i więzadła', en: 'Joints & ligaments' } },
  { key: 'muscles', color: '#b5473f', label: { pl: 'Mięśnie', en: 'Muscles' } },
  { key: 'vessels', color: '#c0392b', label: { pl: 'Naczynia', en: 'Vessels' } },
  { key: 'nerves', color: '#e2c044', label: { pl: 'Układ nerwowy i narządy zmysłów', en: 'Nervous system & sense organs' } },
  { key: 'organs', color: '#c98b78', label: { pl: 'Narządy wewnętrzne', en: 'Internal organs' } },
];

export const DEFAULT_ON = ['bones'];
export const VEIN_COLOR = '#3d5fa8';
export const BRAIN_COLOR = '#d6b8b0';

export const TISSUE_COLORS = {
  cartilage: '#a9c4cc',
  ligament: '#d8cdb0',
  tendon: '#e9e6dc',
  'articular capsule': '#cdbfa3',
  bursa: '#9fb8c8',
  fascia: '#cfc6bd',
  peritoneum: '#d9b8a8',
  teeth: '#f3efe2',
  'teeth-roots': '#efe6cf',
  vein: VEIN_COLOR,
  'pulmonary vein': VEIN_COLOR,
};

/** Tissues hidden until the user turns on "Pokaż błony"; they cover what students look for. */
export const HIDDEN_TISSUES = ['fascia', 'peritoneum'];

const BRAIN_TISSUE = /^(brain|white matter|nucleus|cerebellum|.*lobe|insula|interlobar sulci|lcr)/;
const VEIN_NAME = /\b(vein|veins|venous|sinus|vena|venae)\b/i;

export function colorFor(system, tissue, name, part) {
  if (system === 'muscles' && part === 'belly') return SYSTEMS.find((s) => s.key === 'muscles').color;
  if (system === 'muscles' && part === 'tendon' && !TISSUE_COLORS[tissue]) return TISSUE_COLORS.tendon;
  if (TISSUE_COLORS[tissue]) return TISSUE_COLORS[tissue];
  const sys = SYSTEMS.find((s) => s.key === system);
  if (system === 'vessels' && VEIN_NAME.test(name || '')) return VEIN_COLOR;
  if (system === 'nerves' && BRAIN_TISSUE.test(tissue || '')) return BRAIN_COLOR;
  return sys ? sys.color : '#cccccc';
}

export const UI = {
  pl: {
    title: 'atlas',
    search: 'Szukaj struktury (PL, ENG, łac.)…',
    layers: 'Warstwy',
    showMembranes: 'Pokaż błony (powięzie, otrzewna)',
    hide: 'Ukryj',
    isolate: 'Pokaż tylko to',
    showAll: 'Pokaż wszystko',
    unverified: 'do weryfikacji',
    unverifiedTip: 'Polska nazwa nie została jeszcze sprawdzona',
    loadError: 'Nie udało się wczytać, spróbuj ponownie',
    hint: 'Kliknij strukturę, aby zobaczyć jej nazwę',
    navHelp: 'Sterowanie widokiem',
    navReset: 'Wróć do widoku wyjściowego',
    navMouse: [['Lewy przycisk', 'obrót wokół modelu'], ['Prawy przycisk', 'przesuwanie w górę, w dół i na boki'], ['Shift + lewy', 'przesuwanie'], ['Kółko', 'zbliżenie w miejsce kursora'], ['Dwuklik', 'środek obrotu na klikniętej strukturze'], ['Strzałki', 'obrót, z Shift przesuwanie'], ['+ i −', 'zbliżenie i oddalenie'], ['0', 'widok wyjściowy']],
    navTouch: [['Jeden palec', 'obrót wokół modelu'], ['Dwa palce', 'przesuwanie i zbliżenie'], ['Dwa stuknięcia', 'środek obrotu na strukturze']],
    missing: 'brak',
    noResults: 'Brak wyników',
    close: 'Zamknij',
    tabAtlas: 'Atlas',
    tabExercise: 'Ćwiczenia',
    nowWorking: 'Teraz pracują',
    colorActivity: 'Aktywność',
    colorRole: 'Rola',
    play: 'Odtwórz',
    pause: 'Zatrzymaj',
    seek: 'Przewijanie ruchu',
    roles: { main: 'główny', synergist: 'pomocniczy', stabilizer: 'stabilizujący', antagonist: 'antagonista' },
    contraction: { none: '', eccentric: 'praca ekscentryczna', isometric: 'izometria', concentric: 'praca koncentryczna' },
    contractionShort: { none: 'bez pracy', eccentric: 'skurcz ekscentryczny', isometric: 'skurcz izometryczny', concentric: 'skurcz koncentryczny' },
    angles: {
      hip: 'Biodro', hipAbd: 'Odwiedzenie biodra', hipRot: 'Rotacja biodra', knee: 'Kolano', ankle: 'Staw skokowy',
      trunk: 'Tułów', lumbar: 'Zgięcie tułowia', lumbarSide: 'Skłon boczny', lumbarRot: 'Skręt tułowia', neck: 'Szyja', neckSide: 'Skłon szyi', neckRot: 'Skręt szyi',
      shoulder: 'Bark', shoulderAbd: 'Odwiedzenie barku', shoulderRot: 'Rotacja barku', elbow: 'Łokieć', pronation: 'Obrót przedramienia', wrist: 'Nadgarstek', scapElev: 'Uniesienie barku', scapProtr: 'Wysunięcie barku', grip: 'Chwyt',
      rootPitch: 'Pochylenie', rootRoll: 'Przechylenie', rootYaw: 'Obrót', rootLift: 'Wyskok',
    },
    sideShort: { l: 'L', r: 'P' },
    pickExercise: 'Wybierz ćwiczenie',
    searchExercise: 'Szukaj ćwiczenia…',
    exCount: (n) => `${n} ćwiczeń`,
    noExercises: 'Brak ćwiczeń dla tej frazy',
    categories: { nogi: 'Nogi', posladki: 'Pośladki', plecy: 'Plecy', klatka: 'Klatka piersiowa', barki: 'Barki', ramiona: 'Ramiona', brzuch: 'Brzuch i tułów', cale_cialo: 'Całe ciało', mobilnosc: 'Mobilność i rehabilitacja' },
    exStatusEstimate: 'Role mięśni według anatomii ruchu; brak liczb z badań dla tego ćwiczenia.',
    estimate: 'szacunek',
    estimateLong: 'szacunek: brak danych liczbowych dla tego ćwiczenia',
    now: 'teraz',
    range: 'Zakres w badaniach',
    notInvolved: 'Ten mięsień nie bierze istotnego udziału w tym ćwiczeniu (brak go w danych).',
    sources: 'Źródła',
    exStatus: 'Dane z badań, do weryfikacji. Źródła w karcie mięśnia.',
    exLoading: 'Wczytywanie modelu i przygotowanie ruchu…',
    exError: 'Nie udało się wczytać ćwiczenia. Odśwież stronę.',
  },
  en: {
    title: 'atlas',
    search: 'Search structure (PL, EN, Latin)…',
    layers: 'Layers',
    showMembranes: 'Show membranes (fascia, peritoneum)',
    hide: 'Hide',
    isolate: 'Show only this',
    showAll: 'Show all',
    unverified: 'unverified',
    unverifiedTip: 'The Polish name has not been checked yet',
    loadError: 'Failed to load, try again',
    hint: 'Click a structure to see its name',
    navHelp: 'View controls',
    navReset: 'Back to the starting view',
    navMouse: [['Left button', 'orbit around the model'], ['Right button', 'pan up, down and sideways'], ['Shift + left', 'pan'], ['Wheel', 'zoom to the cursor'], ['Double click', 'set the pivot on the clicked structure'], ['Arrows', 'orbit, with Shift pan'], ['+ and −', 'zoom in and out'], ['0', 'starting view']],
    navTouch: [['One finger', 'orbit around the model'], ['Two fingers', 'pan and zoom'], ['Double tap', 'set the pivot on a structure']],
    missing: 'none',
    noResults: 'No results',
    close: 'Close',
    tabAtlas: 'Atlas',
    tabExercise: 'Exercises',
    nowWorking: 'Working now',
    colorActivity: 'Activity',
    colorRole: 'Role',
    play: 'Play',
    pause: 'Pause',
    seek: 'Scrub through the movement',
    roles: { main: 'prime mover', synergist: 'synergist', stabilizer: 'stabiliser', antagonist: 'antagonist' },
    contraction: { none: '', eccentric: 'eccentric work', isometric: 'isometric hold', concentric: 'concentric work' },
    contractionShort: { none: 'not working', eccentric: 'eccentric contraction', isometric: 'isometric contraction', concentric: 'concentric contraction' },
    angles: {
      hip: 'Hip', hipAbd: 'Hip abduction', hipRot: 'Hip rotation', knee: 'Knee', ankle: 'Ankle',
      trunk: 'Trunk', lumbar: 'Trunk flexion', lumbarSide: 'Side bend', lumbarRot: 'Trunk rotation', neck: 'Neck', neckSide: 'Neck side bend', neckRot: 'Neck rotation',
      shoulder: 'Shoulder', shoulderAbd: 'Shoulder abduction', shoulderRot: 'Shoulder rotation', elbow: 'Elbow', pronation: 'Forearm rotation', wrist: 'Wrist', scapElev: 'Shoulder elevation', scapProtr: 'Shoulder protraction', grip: 'Grip',
      rootPitch: 'Lean', rootRoll: 'Tilt', rootYaw: 'Turn', rootLift: 'Jump',
    },
    sideShort: { l: 'L', r: 'R' },
    pickExercise: 'Choose an exercise',
    searchExercise: 'Search exercises…',
    exCount: (n) => `${n} exercises`,
    noExercises: 'No exercises match',
    categories: { nogi: 'Legs', posladki: 'Glutes', plecy: 'Back', klatka: 'Chest', barki: 'Shoulders', ramiona: 'Arms', brzuch: 'Core', cale_cialo: 'Full body', mobilnosc: 'Mobility and rehab' },
    exStatusEstimate: 'Muscle roles follow movement anatomy; no research numbers for this exercise.',
    estimate: 'estimate',
    estimateLong: 'estimate: no numeric data for this exercise',
    now: 'now',
    range: 'Range in studies',
    notInvolved: 'This muscle plays no significant part in this exercise (not in the data).',
    sources: 'Sources',
    exStatus: 'Research data, to be verified. Sources in the muscle card.',
    exLoading: 'Loading the model and preparing the movement…',
    exError: 'Could not load the exercise. Refresh the page.',
  },
};
