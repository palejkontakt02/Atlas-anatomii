# Realizm grafiki: plan implementacji

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wprowadzić do atlasu i atlasu ćwiczeń zestaw z prób: włókna, światło studyjne, materiały tkanek, naprawę płaskiego cieniowania, okluzję i gradient mięsień–ścięgno wypieczone w wierzchołkach, DQS na nogach i zgrubienie pracujących mięśni, z dwoma poziomami jakości.

**Architecture:** Pipeline (Node, gltf-transform + three-mesh-bvh) po eksporcie z Blendera spawa rozspawane siatki, liczy okluzję i odległość od ścięgna i zapisuje je jako atrybuty `_AO` i `_TDIST`. W przeglądarce wspólny moduł `src/render/` daje materiały tkanek (jeden shader: rozpraszanie, okluzja, gradient, pory kości, włókna mięśni), studio świateł i wybór jakości; używają go `src/viewer.js` i `src/exercise/exercise-view.js`. Deformacja (DQS + zgrubienie) siedzi w `src/exercise/deform.js`.

**Tech Stack:** three.js 0.187, @gltf-transform/core 4.5, meshoptimizer, three-mesh-bvh (nowa zależność, MIT), Vitest, Playwright 1.63.

**Spec:** `docs/superpowers/specs/2026-12-24-realizm-grafiki-design.md`

## Global Constraints

- Modele `public/models/*.glb` rosną łącznie co najwyżej o ok. 15%.
- Węzły i nazwy struktur bez zmian (check-data musi przejść: 2733 węzłów).
- Zgrubienie tylko dla mięśni z liczbami (% MVIC); szacunki nie grubieją.
- Jakość `low` domyślnie przy `pointer: coarse`, wymuszalna `?quality=low|high`; `low` wyłącza włókna.
- Bez migotania z daleka: detal wygaszany przez `fwidth`.
- Istniejące testy (Vitest, check-data, e2e) przechodzą.

## Review Focus

1. Ukrycie warstwy lub struktury po wypieczonej okluzji: cień-duch ma być słaby (sprawdzić zrzutem plecy bez mięśni).
2. Tryb aktywności w ćwiczeniach: kolory mapy ciepła nadal czytelne przy nowych materiałach i świetle.
3. Zaznaczenie (podświetlenie) działa i jest widoczne na nowych materiałach w atlasie i ćwiczeniach.
4. Warstwy bez danych `_AO`/`_TDIST` (naczynia, nerwy, narządy, stawy) renderują się poprawnie.
5. Jakość `low` naprawdę wyłącza włókna (program bez FIBERS).

---

### Task 1: Pipeline: spawanie, okluzja, odległość od ścięgna
**Files:** Create `pipeline/vertex_pass.mjs` (CLI), `pipeline/vertex-lib.mjs` (czyste funkcje); Modify `pipeline/compress.sh`, `package.json`; Test `tests/vertex-lib.test.js`.
- Produces: `isFlatShaded(pos: Float32Array): boolean` (wierzchołków > 2,5 × unikalnych pozycji), `weldSmooth({pos, idx}, angleDeg) -> {pos, nrm, idx}`, `tendonDistance(bellyPos, tendonPos, maxDist) -> Float32Array` (0 przy ścięgnie, 1 dalej niż maxDist), `ambientOcclusion(points, normals, bvhList, {rays, maxDist}) -> Float32Array` (1 = otwarte, mniej = zasłonięte).
- [ ] Testy (RED): rozspawany sześcian → `isFlatShaded` true, po `weldSmooth` 8 pozycji i normalne jednostkowe; `tendonDistance` liniowe; punkt w wewnętrznym narożniku ma AO < punkt na otwartej płaszczyźnie.
- [ ] Implementacja, GREEN. CLI: dla `bones` i `muscles` z `build/raw/`: spawanie siatek płaskich (kąt 60°), `_AO` (BVH z kości i mięśni razem, 24 promienie, 4 cm) i `_TDIST` (brzusiec, 3 cm) jako znormalizowane UNSIGNED_BYTE; zapis do `build/raw/<s>.vp.glb`; `compress.sh` bierze `.vp.glb`, jeśli jest.
- [ ] Weryfikacja: check-data OK, rozmiary w budżecie, atrybuty obecne po kompresji. Commit.

### Task 2: Moduł renderingu
**Files:** Create `src/render/quality.js`, `src/render/fibers.js`, `src/render/tissue.js`, `src/render/studio.js`; Test `tests/render.test.js`.
- Produces: `pickQuality(search, coarse) -> 'low'|'high'`; `addFiberAttributes(muscleMeshes)`; `createTissueMaterial(kind: 'muscle'|'tendon'|'bone'|'cartilage'|'generic', {color, quality}) -> MeshPhysicalMaterial` (defines: FIBERS dla muscle/tendon przy high, HAS_AO/HAS_TDIST zależnie od atrybutów przez `customProgramCacheKey`); `createStudio(renderer, scene, camera) -> {update(target)}`.
- [ ] Testy (RED): `pickQuality`; pole włókien na walcu: współrzędna poprzeczna stała wzdłuż osi; materiał `muscle` przy `low` bez define FIBERS, przy `high` z FIBERS; `generic` bez FIBERS.
- [ ] Implementacja z kodu prób (fibers, materials rozjaśnione, lighting z ACES 1.0), GREEN. Commit.

### Task 3: Atlas i ćwiczenia na nowym renderingu, DQS i zgrubienie
**Files:** Modify `src/viewer.js`, `src/exercise/exercise-view.js`; Create `src/exercise/deform.js`; Test `tests/deform.test.js`.
- Consumes: Task 2. Produces: `dqsAttribute(indices, weights)`, `bellyAttribute(...)`, `patchDeform(material)`; zgrubienie `uBulge = 0.32·√(min(mvic,70)/70)` tylko gdy `mvic !== null`.
- [ ] Testy (RED): `dqsAttribute` = 1 dla wag w całości na nogach, 0 dla tułowia; `bellyAttribute` 0 przy końcach osi, max w środku; mięsień-szacunek ma bulge 0.
- [ ] Implementacja, GREEN; `npx vitest run`, `npm run check-data`, `npx playwright test --trace off` PASS; zrzuty przed/po (ujęcia z prób). Commit.

### Task 4: Weryfikacja i publikacja
- [ ] Pełne testy, zrzuty porównawcze, podgląd na claude.ai, przegląd całości przez świeżego recenzenta, poprawki, push.
