# 4427 TJEK: samlegren-4421 faar 4420 og 4426

Udgangspunkt: origin/samlegren-4421 8bb313b6. Flettet med --no-ff: kost-koblet-aften-4420 (cdb639b6) og kost-i-dag-4426 (28386e20).

## Konflikter
- src/bundleStoerrelse.test.js (begge fletninger): kommentarlinjer beholdt fra alle ordrer, TAL sat efter maaling.
- src/entropi2/kostplan/planAdapter.mjs (4426): begge imports beholdt (gaeldendePlan fra 4416 og efterUgensSlut fra 4426); begge kald staar uaendret. 4426: ingen plan efter ugens slut. 4420: koblet aftensmad uroert.
- AthleteView.jsx og Dashboard.jsx urorte.

## Bundlegraenser (maalt efter fletning)
- samletGzipJs maalt 1236590 (4421 alene 1235238, +1352); 1176500 -> 1177800 (maalt/1,05 = 1177705 rundet op til naermeste 100).
- atletStartGzip maalt 292021; 278100 -> 278200 (maalt/1,05 = 278115 rundet op).
- dashboardGzip, athleteViewGzip, coachStartGzip uaendret (bundleprøven groen).

## Proever
- Alle src-proever (node scripts/test.mjs): 7 blokke, 0 roede, exit 0 (en proeve sprunget over i en eksisterende blok).
- kostKobletAften4420.test.mjs: 4 bestaaet. kostIDag4426.test.mjs: 6 bestaaet.
- Fuld suite (suite-med-cache.mjs, 4427): 2853 filer, 0 roede, exit 0. Ingen burn.mjs kørte.
