# Jak napisać ćwiczenie do atlasu

Ćwiczenie to jeden plik `data/exercises/<id>.json`. Silnik (`src/exercise/pose.js`) ustawia z niego szkielet,
a widok 3D koloruje mięśnie. Ten dokument opisuje format, znaki kątów i narzędzia do sprawdzania.

## Narzędzia

```bash
node scripts/pose-report.mjs data/exercises/<id>.json            # walidacja + wysokości punktów ciała + ostrzeżenia
node scripts/pose-report.mjs data/exercises/<id>.json --json /tmp/p.json \
  && python3 scripts/pose-sheet.py /tmp/p.json /tmp/p.png        # arkusz póz: ludzik z boku i z przodu
```

Arkusz PNG trzeba obejrzeć: lewa strona ciała czerwona, prawa niebieska, żółta kropka to czoło (pokazuje, gdzie
patrzy twarz), szara linia to podłoga, żółta to ławka albo drążek. Górny rząd: widok z boku (przód ciała w prawo).
Dolny rząd: widok z przodu (lewa strona ciała po prawej stronie obrazu).

Wzór poprawnego pliku z danymi z badań: `data/exercises/przysiad.json`.

## Układ i znaki kątów (stopnie)

Zero wszystkich kątów to pozycja anatomiczna: stanie, ręce wzdłuż tułowia, dłonie zwrócone w przód.

| Klucz | Dodatni kierunek |
|---|---|
| `rootPitch` | pochylenie miednicy w przód; 90 = leżenie przodem / podpór, -90 = leżenie tyłem |
| `rootRoll` | przechylenie na lewy bok; 90 = leżenie na lewym boku, -90 na prawym |
| `rootYaw` | obrót całego ciała w lewo |
| `rootLift` | uniesienie całego ciała w metrach (wyskok), np. 0.15 |
| `lumbar` | zgięcie tułowia (klatka względem miednicy) w przód; ujemne = wyprost |
| `lumbarSide`, `lumbarRot` | skłon w lewo, skręt w lewo |
| `neck`, `neckSide`, `neckRot` | zgięcie głowy w przód, skłon w lewo, skręt w lewo |
| `hip` | zgięcie biodra (udo w przód); ujemne = wyprost |
| `hipAbd` | odwiedzenie (noga w bok); ujemne = przywiedzenie |
| `hipRot` | rotacja zewnętrzna |
| `knee` | zgięcie kolana |
| `ankle` | zgięcie grzbietowe; ujemne = wspięcie na palce |
| `shoulder` | zgięcie barku: ramię w przód i w górę (180 = nad głową); ujemne = wyprost w tył |
| `shoulderAbd` | odwiedzenie: ramię w bok (90 = poziomo). Przy `shoulder` 90 działa jak odwiedzenie poziome |
| `shoulderRot` | rotacja zewnętrzna ramienia |
| `elbow` | zgięcie łokcia |
| `pronation` | obrót przedramienia: 0 = podchwyt (dłoń w przód), 90 = chwyt neutralny, 170 = nachwyt |
| `wrist` | zgięcie dłoniowe; ujemne = wyprost (w podporze na dłoniach ok. -80) |
| `scapElev` | uniesienie barku (wzruszenie) w stopniach; dodaje się do ruchu obręczy wyliczanego z uniesienia ramienia |
| `scapProtr` | wysunięcie barku w przód; ujemne = ściągnięcie łopatki (np. -12 w końcowej fazie wiosłowania) |
| `grip` | zaciśnięcie palców 0–1; bez klucza silnik zaciska dłoń na sprzęcie (`barbell`, `bar`, `dumbbells`, `kettlebell`, zwis), poza tym zostawia ją jak w spoczynku |

Kolejność w barku i biodrze: najpierw zgięcie, potem odwiedzenie i rotacja w osiach już zgiętej kości.

Klucz kończyny bez końcówki dotyczy obu stron (`knee`), z końcówką jednej (`knee_l`, `knee_r`); końcówka ma
pierwszeństwo. Strony są lustrzane: `shoulderAbd: 90` odwodzi oba ramiona na zewnątrz.

Skrót `trunk` (tylko ćwiczenia stojące na płaskich stopach): pochylenie tułowia w świecie. Silnik sam wylicza
`rootPitch` i zgięcie bioder tak, żeby stopy stały płasko. Nie łączyć z `rootPitch` ani z `hip` bez końcówki.

Każda krzywa to lista `[t, wartość]`, t rośnie od 0 do 1; między punktami płynne przejście. Ruch ma się
zapętlać: wartości w t=0 i t=1 muszą być równe.

## Podparcie, pin, level

```json
"support": {"type": "floor"}
"support": {"type": "bench", "height": 0.42}                    // plecy/miednica/głowa leżą na ławce
"support": {"type": "bench", "height": 0.45, "points": ["seat"]} // siad na ławce
"support": {"type": "hang", "height": 2.25}                      // dłonie na drążku lub poręczach
"support": {"type": "floor", "platforms": [{"points": ["footl"], "height": 0.3}]}  // skrzynia pod lewą stopą
```

Ciało opada, aż pierwszy punkt dotknie swojego podłoża (podłoga 0, podwyższenie `height`). Podwyższenia rysują
się same jako skrzynie/ławki (`"shape": "none"` wyłącza rysowanie).

Punkty ciała: `heell heelr balll ballr toel toer kneel kneer handl handr wristl wristr fingersl fingersr elbowl
elbowr ischiuml ischiumr trochanterl trochanterr scapulal scapular shoulderSidel shoulderSider sacrum chest
pelvisFront headBack headTop forehead`. Grupy: `feet footl footr toes heels hands handl handr knees kneel kneer
elbows shoulders pelvis seat`.

`pin`: grupa, która nie przesuwa się w poziomie (domyślnie `feet`, w zwisie `hands`). W podporze `hands`,
w leżeniu `pelvis`, w ćwiczeniach na jednej nodze `footl`.

`level`: silnik sam dobiera poprawkę jednego kąta, żeby dwa punkty były na zadanej różnicy wysokości. Używaj
zamiast ręcznego dopasowywania:

```json
"level": [{"adjust": "rootPitch", "a": "hands", "b": "toes"}]                 // podpór: dłonie i palce stóp na podłodze
"level": [{"adjust": "rootPitch", "a": "hands", "b": "toes"}, {"adjust": "wrist", "a": "fingersl", "b": "wristl"}]  // + płaska dłoń
"level": [{"adjust": "knee_r", "a": "balll", "b": "toer"}]                     // wykrok: tylna stopa na palcach
"level": [{"adjust": "knee", "a": "scapulal", "b": "toes", "offset": 0.42, "range": 60}]  // leżenie na ławce, stopy na podłodze
"level": [{"adjust": "rootPitch", "a": "hands", "b": "heels", "offset": 0.9}] // wiosłowanie pod drążkiem
```

`adjust` to klucz kąta (bez końcówki = obie strony), `range` to największa poprawka w stopniach (domyślnie 45).
Raport pokazuje kąt po poprawce i ostrzega, gdy rozwiązania nie ma.

## Sprzęt

`"equipment": [{"type": "..."}]`. Rysowane: `barbell` (`at`: `hands` | `back` | `front` | `hips`), `bar` (sam drążek
w dłoniach, `length`), `dumbbells` i `kettlebell` (opcjonalnie `side`: `l`/`r`), `pullup_bar` i `parallel_bars`
(przy `hang`), `backrest` (oparcie albo ściana za plecami). Tylko informacyjnie: `band`, `cable`, `machine`,
`ball`, `wall`. Sztanga w dłoniach leży na linii między dłońmi, więc ustaw `pronation` zgodnie z chwytem.

## Pola pliku

```json
{
 "id": "pompka", "version": 2,
 "name": {"pl": "Pompka", "en": "Push-up"},
 "summary": {"pl": "Jedno zdanie: pozycja, zakres, na co zwrócić uwagę.", "en": "..."},
 "category": "klatka",            // nogi posladki plecy klatka barki ramiona brzuch cale_cialo mobilnosc
 "status": "do_weryfikacji",
 "duration": 4,                   // sekundy jednego powtórzenia
 "support": {...}, "pin": "...", "level": [...], "equipment": [...],
 "show": ["elbow", "shoulder"],   // 2–4 kąty pokazywane w interfejsie
 "phases": [{"id": "down", "name": {"pl": "Opuszczanie", "en": "Lowering"}, "from": 0.1, "to": 0.5, "contraction": "eccentric"}],
 "angles": {"elbow": [[0, 0], [0.5, 95], [1, 0]]},
 "anglesSources": ["id_zrodla"], "anglesNote": {"pl": "...", "en": "..."},
 "muscles": [...], "sources": [...]
}
```

Fazy pokrywają 0–1 bez przerw; `contraction`: `none` | `eccentric` | `isometric` | `concentric` (dla mięśni
głównych w tej fazie).

## Mięśnie: uczciwość danych

Każdy wpis: `ids` (identyfikatory z `data/structures.csv`, kolumna `id`; sprawdź grepem, wiele mięśni ma osobne
głowy, np. `long_head_of_biceps_brachii`), opcjonalnie `side` (`l`/`r`, gdy strony pracują inaczej), `role`
(`main` | `synergist` | `stabilizer` | `antagonist`), `note` (pl i en: co robi ten mięsień w tym ćwiczeniu),
`sources`.

Liczby tylko z badań:

- `curve` (% MVIC w czasie, 0–100) wolno podać **tylko wtedy**, gdy źródło, które naprawdę otworzyłeś
  (PubMed albo pełny tekst), podaje % MVIC tego mięśnia w tym ćwiczeniu albo w bardzo bliskim wariancie.
  Wtedy: `estimate: false`, `range` z liczbami ze źródła (np. `"45–62% MVIC"`), `sources` z identyfikatorem,
  a w `note` informacja, jeśli badano wariant. Kształt krzywej: szczyt równy wartości ze źródła, przebieg
  zgodny z fazami (narasta w pracy koncentrycznej, niższy w ekscentrycznej, blisko 0 w spoczynku).
- Bez takiego źródła: bez `curve`, `estimate: true`, sama rola. To nie jest gorszy wpis, tylko uczciwy.
- Nie wymyślaj cytowań. Każde źródło: `{"id", "cite", "url", "evidence"}`; `url` z PMID albo DOI sprawdzonym
  narzędziem, `evidence` to jedno zdanie z liczbami, które źródło podaje.

Zwykle 6–12 wpisów na ćwiczenie: mięśnie główne, pomocnicze i stabilizatory.

## Kryteria gotowego ćwiczenia

1. `pose-report` kończy się bez błędów danych; każde ostrzeżenie jest usunięte albo świadomie zamierzone.
2. Arkusz póz wygląda jak to ćwiczenie w obu widokach: właściwa pozycja, zakres ruchu, kierunek twarzy,
   nic nie przechodzi przez podłogę ani ławkę, dłonie i stopy są tam, gdzie mają być.
3. Kąty w skrajnych pozycjach są realistyczne (zakresy ruchu stawów), ruch zaczyna i kończy się tak samo.
4. Nazwy i opisy po polsku i po angielsku, polskie znaki, bez myślników „—”.

## Co silnik robi sam

- **Krzywe.** Między klatkami prowadzi gładką krzywą bez przestrzeleń; ruch nie staje na każdej klatce. Zatrzymanie
  wymaga dwóch klatek o tej samej wartości.
- **Kręgosłup.** `lumbar*` rozkłada na trzy poziomy odcinka lędźwiowego, `neck*` na dwa poziomy szyi.
- **Obręcz barkowa.** Obojczyk i łopatka to osobne segmenty. Gdy ramię idzie w górę, obojczyk unosi się (do 12°)
  i cofa, a łopatka obraca się w górę (do 22°); przy sięganiu w przód bark się wysuwa. Proporcje pochodzą z pomiarów
  (Ludewig 2009, McClure 2001), opis w `docs/zrodla-naukowe.md`. Kąty `shoulder*` nadal opisują ramię względem klatki piersiowej.
- **Stopy.** Stopa, która przez cały cykl stoi na podłożu (pięta i śródstopie na jednym poziomie, bez kroku ponad 30 cm),
  jest przypięta do miejsca z t = 0 i leży płasko; kolano i biodro tej nogi dopasowują się do niej. Gdy stoi tylko jedna
  stopa, a `pin` to `feet`, nieruchoma zostaje stojąca stopa. `"plant": false` w ćwiczeniu wyłącza przypinanie.
- `node scripts/pose-audit.mjs` wypisuje dla wszystkich ćwiczeń przypięte stopy i miejsca, gdzie silnik nie spełnił warunków.

## Ograniczenia silnika

Żebra i odcinek piersiowy są jedną sztywną bryłą (brak zaokrąglenia pleców w odcinku piersiowym), kciuk i palce stóp
są sztywne, łopatka obraca się w górę mniej niż w pomiarach (ok. 34° zamiast 37–50°). Mięśnie są rozciągane między kośćmi, a nie symulowane:
przy skrajnych zakresach mogą się nienaturalnie rozpłaszczać. Ćwiczenie, którego nie da się pokazać uczciwie, lepiej
pominąć i zgłosić.
