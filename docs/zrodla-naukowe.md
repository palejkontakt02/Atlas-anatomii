# Źródła naukowe atlasu

Spis źródeł, z których atlas bierze kształt struktur i zasady ruchu. Każda pozycja mówi, co z niej wzięliśmy i gdzie to siedzi w kodzie albo danych. Zasada bez zmian: **bez źródła nie wpisujemy liczb**. Dane o pracy mięśni w poszczególnych ćwiczeniach mają własne źródła w polu `sources` każdego pliku `data/exercises/*.json`.

## 1. Kształt struktur (model 3D)

| Źródło | Co daje | Licencja |
| --- | --- | --- |
| BodyParts3D, Database Center for Life Science, Tokio (https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html) | siatki narządów, kości i mięśni zbudowane na podstawie rezonansu całego ciała dorosłego mężczyzny, opisane identyfikatorami FMA | CC BY-SA 2.1 JP |
| Z-Anatomy (https://github.com/Z-Anatomy/Models-of-human-anatomy) | opracowanie BodyParts3D: poprawione przyczepy, podział na warstwy, nazwy | CC BY-SA 4.0 |
| Terminologia Anatomica 2, FIPAT | nazwy łacińskie i angielskie | plik `TA2.csv` z Z-Anatomy |

Ograniczenie: to jeden osobnik w pozycji anatomicznej. Model nie pokazuje zmienności anatomicznej ani zmiany kształtu mięśnia przy skurczu.

## 2. Ruch stawów (silnik `src/exercise/pose.js`)

### Obręcz barkowa

- Ludewig PM i in. Motion of the shoulder complex during multiplanar humeral elevation. J Bone Joint Surg Am 2009;91(2):378-389. https://doi.org/10.2106/JBJS.G.01483
  Czujniki wkręcone w kości, n=12. Przy unoszeniu ramienia obojczyk unosi się średnio o 6° (z 11° do 17°), cofa o 16° i obraca wokół osi długiej o 31°. Łopatka w spoczynku jest obrócona 41° do przodu względem płaszczyzny czołowej.
- Ludewig PM, Braman JP i in. In vivo assessment of scapulohumeral rhythm during unconstrained overhead reaching in asymptomatic subjects. J Shoulder Elbow Surg 2009. https://doi.org/10.1016/j.jse.2009.02.001
  Rotacja łopatki w górę rośnie z 11,4° do 48,6°; stosunek ruchu w stawie ramiennym do ruchu łopatki 2,3 przy unoszeniu i 2,7 przy opuszczaniu.
- McClure PW i in. Direct 3-dimensional measurement of scapular kinematics during dynamic movements in vivo. J Shoulder Elbow Surg 2001;10(3):269-277. https://doi.org/10.1067/mse.2001.112954
  Rotacja łopatki w górę 50° (SD 4,8°), pochylenie do tyłu 30°, rotacja zewnętrzna 24°.

Zastosowanie: obojczyk i łopatka to osobne segmenty. Obojczyk unosi się do 12° i cofa do 14°, łopatka obraca się w górę wokół osi prostopadłej do swojej płaszczyzny (obróconej 41° do przodu). Razem daje to ok. 34° rotacji łopatki w górę przy ręce nad głową. To mniej niż w pomiarach (37–50°): model nie ma skóry ani ślizgu łopatki po żebrach, więc większy obrót wysuwa jej dolny kąt poza obrys tułowia. Rotacji obojczyka wokół osi długiej i pochylenia łopatki do tyłu silnik nie odtwarza.

### Kręgosłup lędźwiowy

- Pearcy M, Portek I, Shepherd J. Three-dimensional x-ray analysis of normal movement in the lumbar spine. Spine 1984;9(3):294-297. https://doi.org/10.1097/00007632-198404000-00013
  Każdy segment lędźwiowy ma ok. 14° zakresu zgięcia z wyprostem, dolne segmenty nieco więcej niż górne.
- Breen A i in. A reference database of standardised continuous lumbar intervertebral motion analysis. Front Bioeng Biotechnol 2021. https://doi.org/10.3389/fbioe.2021.745837
  Zakresy segmentów: L2–L3 9,5°, L3–L4 10,6°, L4–L5 10,4°, L5–S1 5,7°.

Zastosowanie: zgięcie odcinka lędźwiowego rozkłada się na trzy poziomy w udziałach 0,36 (L4–S1), 0,40 (L2–L4) i 0,24 (L1–L2 z przejściem piersiowo-lędźwiowym). Kręgosłup piersiowy pozostaje sztywny.

### Rytm lędźwiowo-miedniczny

- Esola MA i in. Analysis of lumbar spine and hip motion during forward bending in subjects with and without a history of low back pain. Spine 1996;21(1):71-78. https://doi.org/10.1097/00007632-199601010-00017
  Pełny skłon 111°: 41,6° z kręgosłupa lędźwiowego, 69,4° z bioder. Stosunek zgięcia lędźwi do bioder: 1,9 w pierwszych 30°, 0,9 między 30° a 60°, 0,4 między 60° a 90°.

Zastosowanie: krzywa `lumbar` w `data/exercises/sklon_w_przod.json`. Kręgosłup zgina się najpierw, biodra kończą ruch.

### Kręgosłup szyjny

- Anderst WJ i in. Continuous cervical spine kinematics during in vivo dynamic flexion-extension. Spine J 2014;14(7):1221-1227. https://doi.org/10.1016/j.spinee.2013.08.019
  Ciągły ruch segmentów C2–C7 mierzony rentgenem dwupłaszczyznowym.

Zastosowanie: na razie tylko jakościowo. Zgięcie szyi dzieli się po połowie między dolną szyję i połączenie z głową. Rozkład według segmentów czeka na wdrożenie.

### Chwyt

- Lee JW, Rim K. Measurement of finger joint angles and maximum finger forces during cylinder grip activity. J Biomed Eng 1991;13(2):152-162. https://doi.org/10.1016/0141-5425(91)90062-c
  Zgięcie w stawach śródręczno-paliczkowych i międzypaliczkowych bliższych rośnie, gdy średnica walca maleje; w stawach dalszych jest stałe.
- Gülke J i in. Motion coordination patterns during cylinder grip analyzed with a sensor glove. J Hand Surg Am 2010;35(5):797-806. https://doi.org/10.1016/j.jhsa.2009.12.031
  n=48: stawy międzypaliczkowe bliższe zginają się bardziej (średnio 43°) niż śródręczno-paliczkowe (28°) i dalsze (26°).

Zastosowanie: przy chwycie palce II–V zginają się bardziej w stawie międzypaliczkowym bliższym niż w śródręczno-paliczkowym (88° do 72° przy pełnym zaciśnięciu). Same wartości dla gryfu 28 mm są przyjęte, nie zmierzone: źródła podają kąty dla grubszych walców.

## 3. Źródła do wykorzystania w kolejnym kroku

Otwarte nagrania ruchu (motion capture) pozwolą zastąpić kąty wpisane ręcznie pomiarem. Żadne z nich nie jest jeszcze w atlasie.

| Zbiór | Zawartość | Licencja |
| --- | --- | --- |
| UI-PRMD, University of Idaho (https://www.idahofallshighered.org/vakanski/ui-prmd.html) | 10 ruchów rehabilitacyjnych, 10 osób po 10 powtórzeń, kąty stawów z systemu Vicon: głęboki przysiad, wykrok, wykrok boczny, wstawanie z krzesła, unoszenie prostej nogi, odwodzenie i wyprost barku, rotacje barku, unoszenie w płaszczyźnie łopatki | PDDL 1.0 (domena publiczna) |
| AddBiomechanics Dataset (https://addbiomechanics.org/download_data.html) | 273 osoby, ponad 70 godzin ruchu z siłami reakcji podłoża i kinematyką stawów | CC BY 4.0 |
| REHAB24-6 (https://zenodo.org/records/13305826) | 6 ćwiczeń rehabilitacyjnych, pozycje 26 stawów | sprawdzić przed użyciem |
| Geometria kończyny dolnej z Visible Human, University of Denver. Sci Data 2023. https://doi.org/10.1038/s41597-022-01905-2 | 76 mięśni, 28 kości, chrząstki i więzadła kobiety i mężczyzny, do porównania kształtu mięśni | sprawdzić przed użyciem |
| Model całego ciała OpenSim, Rajagopal i in. (https://simtk.org/projects/full_body) | przebieg i parametry mięśni kończyny dolnej | sprawdzić przed użyciem |

## 4. Czego nadal nie ma

- Kąty większości ćwiczeń są wpisane na podstawie opisów techniki, a nie nagrań ruchu.
- Mięśnie zmieniają kształt tylko przez rozciąganie siatki: nie grubieją przy skurczu.
- Kręgosłup piersiowy, kciuk i palce stóp są sztywne.
- Liny, gumy i maszyny są uproszczone.

## 5. Wygląd tkanek: plansze atlasu

Wzorzec kolorów i tła to barwne plansze z atlasu: J. Sobotta, *Atlas and Text-book of Human Anatomy*, tom 1, 1914
(domena publiczna, skan w Internet Archive, identyfikator `atlastextbookofh01sobouoft`). Z plansz mięśni tułowia i kończyny
dolnej zmierzono średnie kolory:

| Tkanka | Cień | Środek | Światło |
|---|---|---|---|
| Mięsień | `#b9502a` | `#e07f50` | `#f6b87c` |
| Ścięgno, powięź | `#f0dfb5` | `#fef5d3` | `#fefadb` |

Co z tego weszło do atlasu:

- kolor bazowy mięśni, ścięgien, więzadeł, powięzi i kości (`src/config.js`),
- barwa rozproszenia pod powierzchnią, cieni w szczelinach i przejścia mięsień–ścięgno (`src/render/tissue.js`),
- cieplejsze światła studia (`src/render/studio.js`),
- jasne tło w kolorze papieru planszy, domyślne; ciemne studio można włączyć w panelu sterowania widokiem.

Czego to nie zmienia: kształty struktur nadal pochodzą z modelu Z-Anatomy / BodyParts3D. Z dwuwymiarowej planszy nie da się
odtworzyć siatki 3D, więc plansze posłużyły tylko jako wzorzec barw i sposobu przedstawienia. Skany plansz nie są częścią
repozytorium ani aplikacji.

## 6. Opisy układu nerwowego i unerwienie mięśni

`data/descriptions/` zawiera opisy 314 struktur warstwy nerwowej (przebieg, korzenie, unerwienie ruchowe i czuciowe, funkcja,
objawy uszkodzenia) oraz unerwienie mięśni (nerw, segmenty, splot). `node scripts/build-descriptions.mjs` skleja części
w `data/descriptions.json` i sprawdza identyfikatory. Treść opracowano na podstawie anatomii podręcznikowej (Bochenek
i Reicher, *Anatomia człowieka*; *Gray's Anatomy*), bez cytowania pojedynczych stron. Status: do weryfikacji przez specjalistę,
tak jak polskie nazwy.

## 7. Pomiary ruchu wpisane do ćwiczeń (UI-PRMD)

Zbiór: Vakanski A, Jun HP, Paul D, Baker R. *A Data Set of Human Body Movements for Physical Rehabilitation Exercises.*
Data 2018;3(1):2, https://doi.org/10.3390/data3010002. Licencja PDDL 1.0 (domena publiczna). Pomiar optyczny Vicon, 10 zdrowych
osób, poprawne wykonania; do średnich weszły 3 powtórzenia każdej osoby.

`scripts/mocap/ui_prmd.py` liczy średnie krzywe (21 punktów, zmiana względem pozycji wyjściowej, odchylenie między osobami)
i zapisuje je w `data/mocap/ui-prmd.json`. `scripts/mocap/apply_ui_prmd.py` wpisuje je do ćwiczeń.

| Ruch w zbiorze | Zmierzone szczyty (średnia ± SD) | Ćwiczenie w atlasie | Co wpisano |
|---|---|---|---|
| Głęboki przysiad (m01) | kolano 122° ± 13°, biodro 96° ± 14°, staw skokowy 30° ± 5°, tułów 32° ± 8°, klatka względem miednicy 28° ± 15° | `przysiad` | pełne krzywe kolana, stawu skokowego, tułowia i zgięcia lędźwiowego |
| Odwodzenie barku stojąc (m07) | uniesienie ramienia o 125° ± 12°, linia barków przechyla się o 11° ± 3° | `wznosy_bokiem` | przebieg w czasie; zakres zostaje z opisu techniki (do poziomu barków) |
| Wznos w płaszczyźnie łopatki (m10) | uniesienie o 70° ± 21°, płaszczyzna ok. 40° od czołowej | `wznosy_w_plaszczyznie_lopatki` | przebieg w czasie; zakres z opisu techniki |
| Wykrok w linii (m03) | kolano przednie 86° ± 20°, tylne 80° ± 17°, tułów pionowo (2° ± 2°) | `wykrok` | nic; ręczne kąty (86° i 91°) mieszczą się w pomiarze |
| Wykrok boczny (m04) | kolano 78° ± 11°, biodro 73° ± 10°, tułów 28° ± 6° | `wykrok_boczny` | nic; ręczne kąty (85°, 94°, 34°) są wyższe od średniej, do poprawy razem z ustawieniem stóp |

Ograniczenia: kolumny kątów Vicon zidentyfikowano na danych przysiadu, bo tabela w publikacji jest przesunięta względem plików.
Kąty barku w zapisie Eulera są w tym zbiorze niestabilne, więc uniesienie ramienia liczone jest z położeń znaczników
(bark, łokieć). Pozostałe 116 ćwiczeń nadal ma kąty z opisów techniki. Otwartych pomiarów optycznych dla martwego ciągu,
wyciskania, podciągania i podporów nie znaleziono; zbiór MM-Fit obejmuje część z nich, ale nie ma licencji.

## 8. Dokładniejszy model 3D: stan

**Kości: zrobione.** 97 kości ma teraz kształt ze skanów tomografii komputerowej: zbiór *Visible Human Full-Skeleton
3D Bone Models* (BoneHub, CC BY 4.0, <https://huggingface.co/datasets/BoneHub/visible-human-3d-models>), osoba „Male”
z Visible Human Project. Skan kości udowej ma 217 tys. trójkątów; w atlasie było ich 2,4 tys., po podmianie jest 19 tys.

Jak to działa (`scripts/bones/`):

1. `export-atlas-bones.mjs` zrzuca kości atlasu (samą kość, bez chrząstek stawowych tej samej struktury).
2. `fit_all.py` pobiera STL, upraszcza siatkę (350 tys. trójkątów na m², od 3 do 24 tys. na kość) i dopasowuje ją
   do kości atlasu: ustawienie osiami głównymi, ICP z podobieństwem, na końcu przekształcenie afiniczne.
   Skan pochodzi od innej osoby, więc kość dostaje położenie i proporcje kości atlasu; dzięki temu mięśnie, więzadła
   i chrząstki atlasu nadal do niej pasują. Średnia odległość powierzchni po dopasowaniu: 1,7 mm.
3. `replace-bones.mjs` wymienia geometrię w `public/models/bones.glb` (nazwy, materiały i chrząstki zostają)
   i liczy od nowa okluzję; potem kompresja Meshopt bez upraszczania.

Co zostało z atlasu i dlaczego:

- czaszka, mostek, paliczki: skan ma je jako jedną bryłę, atlas jako osobne kości z nazwami;
- kość ramienna, promieniowa i łokciowa: po dopasowaniu końce stawowe rozmijały się z chrząstkami łokcia;
- 17 kości odrzuconych automatycznie (za duży błąd albo rozciągnięcie ponad 45%): m.in. skokowa, łódeczkowata,
  czworoboczna mniejsza, żebra I i XII; kość parzysta jest wymieniana tylko razem z drugą stroną.

Plik kości urósł z 3,4 do 4,5 MB, liczba trójkątów warstwy z 477 do 717 tys.

Materiał kości (`src/render/tissue.js`): usunięte ciemne „ziarno” (wypukłości z szumu o dużej częstotliwości),
gładka powierzchnia w kolorze kości słoniowej z łagodnymi plamami i ciepłym tonem w zagłębieniach.

**Mięśnie, ścięgna, więzadła: bez zmian.** Open3Dmodel (AnatomyTool, CC BY-SA 4.0) pozostaje najlepszym kandydatem,
ale serwer plików `caskanatomy.info` ma wygasły certyfikat TLS i plików nie pobrano. Skanów całego ciała z nazwanymi
mięśniami w otwartej licencji nie znaleziono.

## 9. SAME-Limb: sprawdzenie kątów, bez zmian w ćwiczeniach

Zbiór SAME-Limb (CC BY 4.0, <https://doi.org/10.57967/hf/9950>; 30 osób, optyczny pomiar ruchu) podaje tylko kąt kolana
i stawu skokowego, liczony z trzech znaczników, a nie w układzie klinicznym. Policzone szczyty (10 osób, po 2 próby):

| Ruch w zbiorze | Kolano | Staw skokowy | W atlasie |
|---|---|---|---|
| „Deadlift” | 85° ± 5° | zgięcie grzbietowe 35° ± 4° | martwy ciąg: kolano 80° (zgodne); staw skokowy 14° |
| Heel raise | 3° ± 2° | zgięcie podeszwowe 25° ± 12° | wspięcia na palce: 35° (w rozrzucie), kolano 3° (zgodne) |
| Vertical jump | 38° ± 14° | 23° grzbietowo, 39° podeszwowo | brak odpowiednika (przysiad z wyskokiem to inny ruch) |

Kolano potwierdza wartości z atlasu. Kąta stawu skokowego nie przeniesiono: kąt z trzech znaczników (goleń, kostka,
palce) rośnie też przy zgięciu palców i uniesieniu pięty, więc zawyża zgięcie grzbietowe. Ćwiczeń nie zmieniono.

## 10. Generator styków (`scripts/conform/`)

Cel: usunąć odstępy na połączeniach struktur (chrząstka a kość, więzadło a kość, ścięgno a kość), zwłaszcza po wymianie
kości na skany.

Pomiar (`conform.py`, raport): dla każdego wierzchołka leżącego do 8 mm od kości liczony jest lokalny odstęp, czyli
najmniejsza odległość do kości w promieniu 6 mm w obrębie tej samej części. Przed poprawką odstęp ponad 1 mm miało:
chrząstki 32%, więzadła 46%, torebki stawowe 37%, ścięgna 39%, brzuśce mięśni 45% takich wierzchołków.

Jak działa:

1. **Podążanie za kością.** Każdy punkt starej powierzchni wymienionej kości dostaje przesunięcie do najbliższego punktu
   nowej powierzchni tej samej kości. Tkanki przy kości przesuwają się razem z nią (pełna waga do 4 mm, zanik do 20 mm).
2. **Domykanie styków.** Fragment więzadła, ścięgna, torebki albo brzuśca, który leży przy kości lub chrząstce, ale jej
   nie dotyka (odstęp do 3 mm, brzuśce do 2 mm), przesuwa się o ten odstęp i zostaje 0,4 mm nad powierzchnią.
   Chrząstek ten krok nie rusza: dociągane z dwóch stron (łąkotki) traciły kształt.
3. **Wygładzenie pola przesunięć** w obrębie części (5 przebiegów po 14 sąsiadach), żeby sąsiednie wierzchołki szły razem.

Po poprawce odstęp ponad 1 mm ma: chrząstki 23%, więzadła 25%, torebki 25%, ścięgna 25%, brzuśce 33% wierzchołków
przy kości. Reszta to odstępy większe niż próg, czyli struktury, które w modelu źródłowym biegną obok kości, a nie do niej.

Pierwsza wersja (dociąganie do 5 mm, bez wygładzania, z chrząstkami) dawała 5–7%, ale rwała więzadła kolana
i kręgosłupa i zniekształcała łąkotki; została odrzucona po obejrzeniu zrzutów.

Ograniczenie: generator nie tworzy geometrii ze zdjęć. Przesuwa istniejące siatki; kształt kości pochodzi ze skanów
tomografii, a kolory z plansz atlasu (rozdz. 5).

Uruchomienie: `export-layer.mjs` (kości sprzed podmiany, kości, stawy, mięśnie) → `conform.py` → `import-layer.mjs`
→ kompresja `gltf-transform optimize --compress meshopt --simplify false`.
