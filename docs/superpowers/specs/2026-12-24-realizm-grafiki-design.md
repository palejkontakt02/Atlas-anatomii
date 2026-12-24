# Realizm grafiki atlasu: projekt

Data: 2026-12-24 · Autor: Seba (Sebastian Palej) + Claude · Status: do akceptacji

## Po co
Grafika atlasu i atlasu ćwiczeń ma być jak najbardziej realistyczna, lepsza niż w aplikacji **3D Anatomy** (Education Mobile), którą Seba wskazał jako wzór. 3D Anatomy ma malowane tekstury włókien, ale jej animacje mięśni to tylko filmy. Nasza przewaga ma wynikać z realizmu w interaktywnym 3D, także w ruchu.

## Cele
- Mięśnie z widocznymi włóknami, które reagują na światło, wzdłuż kierunku mięśnia.
- Bryły mięśni czytelne jak w atlasie: ciemniejsze szczeliny między mięśniami, jaśniejszy środek brzuśca, płynne przejście kolorem od mięśnia do ścięgna.
- Tkanki z własnym charakterem: mięsień wilgotny i lekko półprzezroczysty, ścięgno perłowe z połyskiem, kość matowa i porowata, chrząstka niebiesko-perłowa.
- Oświetlenie studyjne: światło kluczowe, wypełniające i konturowe, tło z gradientem, wygładzone krawędzie.
- Bez „futra” i płaskiego cieniowania na mięśniach (dziś np. skośny zewnętrzny brzucha).
- W ruchu: bez zapadania pośladka i kolana w dole przysiadu; pracujący mięsień lekko grubieje proporcjonalnie do aktywności z badań.
- Te same poprawki w atlasie i w atlasie ćwiczeń.

## Poza zakresem
- Nowy model, kupione modele, tekstury na UV (droga C) — wracamy do tego tylko, jeśli ten zestaw nie wystarczy.
- Gęstsza geometria (próba: +600 tys. trójkątów bez widocznego zysku).
- Ambient occlusion liczony na żywo jako domyślny (próba: podwaja rysowanie, mały zysk). Najwyżej opcja „wysoka jakość” na komputerze w przyszłości.
- Lista ćwiczeń i rozbudowa silnika ruchu o inne płaszczyzny (osobny temat).

## Czego nie może robić (anti-goals)
- Wyglądać jak wosk, galareta albo plastik (przesadzone rozpraszanie, przesadny połysk).
- Migotać, falować (mora) ani „pływać” wzorem podczas obrotu lub animacji.
- Wyraźnie spowolnić telefonu względem obecnej wersji ani znacząco powiększyć plików (cel: modele ≤ +15%).
- Pokazywać zgrubienia mięśnia, dla którego nie ma liczb w badaniach (mięśnie „szacunek” nie grubieją).

## Rozważone podejścia
- **A. Realizm w renderingu obecnego modelu (WYBRANE przez Sebę 2026-12-24).** Shadery, materiały, światło, dane per wierzchołek liczone w pipeline. Zero kosztów, licencja i nazwy bez zmian.
- B. Komercyjny model z teksturami: koszt i licencja sprzeczne z założeniami atlasu. Odrzucone.
- C. Wypalone tekstury na UV: większe pliki i wolniejsze wczytywanie na telefonie. Odłożone.

## Wyniki prób (2026-12-24, kod w `spike/realism/`, zrzuty w `build/realism/`)
| Technika | Ocena 0–5 | Decyzja |
|---|---|---|
| Włókna proceduralne (pole kierunku z PCA i ścięgien, szum anizotropowy, bump) | 3 | wchodzi |
| Światło studyjne, tonemapping, MSAA, gradient tła | 3 | wchodzi |
| Materiały tkanek | 2 (za ciemno) | wchodzi po rozjaśnieniu |
| AO na żywo (GTAO/SSAO) | 1, ×2 rysowanie | nie |
| Mniej uproszczona geometria | 1 | nie; za to naprawa 18 rozspawanych siatek |
| DQS na nogach + zgrubienie | 3 | wchodzi |
| Analiza konkurencji | — | wskazała okluzję wypieczoną w wierzchołkach jako największy brak |

## Jak to działa (ustalenia)
- **Pipeline, siatki:** siatki rozspawane (płaskie cieniowanie; m.in. skośny zewnętrzny brzucha, wielodzielny, długi szyi) są spawane po pozycji i dostają gładkie normalne. Ostre krawędzie kości zostają.
- **Pipeline, okluzja i gradient (nowe, z krótką próbą na początku):** dla kości i mięśni liczona raz okluzja otoczenia per wierzchołek (z sąsiednimi strukturami) i odległość od ścięgna; zapisane w GLB jako dodatkowe atrybuty wierzchołków (8 bitów). Shader mnoży przez nie kolor i odbicia. Przy ukryciu warstwy może zostać lekki „cień-duch” — akceptujemy, jeśli jest słaby; inaczej dwa zestawy okluzji (własna i z otoczeniem).
- **Wspólny moduł renderingu** dla atlasu i ćwiczeń: materiały tkanek, włókna, przybliżone rozpraszanie, użycie okluzji, światło studyjne.
- **Włókna:** liczone w przeglądarce przy wczytaniu (ok. 150 ms, zero bajtów w plikach), wygaszane z odległości. Mięśnie pierzaste dostają przybliżony kierunek; tablica ręcznych poprawek kierunku jest możliwa później.
- **Ruch:** skórowanie dual quaternion tylko tam, gdzie waga należy do miednicy i nóg; zgrubienie brzuśca tylko dla mięśni z liczbami (% MVIC) w danych ćwiczenia.
- **Jakość:** dwa poziomy, „pełna” i „lżejsza”. Lżejsza (domyślna na urządzeniach dotykowych, do wymuszenia parametrem w adresie) wyłącza włókna i część efektów. Ostateczny podział efektów po pomiarze na prawdziwym telefonie.

## Decyzje zostawione wykonawcy
- Dokładna paleta i parametry materiałów (punkt wyjścia: próba „materials”, jaśniejsza).
- Wybór tonemappingu (AgX / Neutral / ACES) na podstawie zrzutów z próby „lighting”.
- Sposób liczenia okluzji (Blender lub Node) i jej siła — po krótkiej próbie.
- Usunięcie śladów debugowania z kodu prób.

## Jak sprawdzamy
- Te same ujęcia co w próbach (plecy, przód z bliska, przysiad, bark i udo z bliska, biodro i kolano z boku): zrzuty przed/po.
- Testy jednostkowe i e2e atlasu i ćwiczeń przechodzą; kontrola danych przechodzi.
- Liczby: rozmiar modeli, wywołania rysowania, trójkąty; płynność na telefonie do sprawdzenia przez Sebę.

## Co jest potrzebne od Seby
- Akceptacja projektu.
- Sprawdzenie na własnym telefonie płynności obu poziomów jakości.
