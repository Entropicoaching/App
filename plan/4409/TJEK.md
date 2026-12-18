# 4409 tjek
Fletning på samlegren-4325 (fra 621322ef): 4405 (75d9dd71) og derefter 4408 (20d21799), merge uden rebase.
Eneste konflikt: src/bundleStoerrelse.test.js (TAL-linjen). AthleteView.jsx og Dashboard.jsx er uændrede.

Målt flettet build (gzip): samlet 1228507, dashboard 115505, athleteView 48797, atletStart 291926, coachStart 354309.
Nye tal (målt/1,05 rundet op til 100): samletGzipJs 1170100, dashboardGzip 110100, athleteViewGzip 46500, atletStartGzip 278100, coachStartGzip 337500.
Effektiv grænse ligger under 0,1 % over målt værdi.

Trin 3 (tabellen fremgangsrapport_v1 findes ikke): ny e2e/fremgangsrapport-mangler-4409.spec.mjs med E2E_HIDE_TABLES=fremgangsrapport_v1.
Coachens atletkort (Månedsrapport-knappen findes og kan trykkes), atletens Hjem og Fremgang: ingen fejltekst, ingen tom skærm, ingen sidefejl, ingen sidelæns rulning.
Ingen rettelse i appen var nødvendig, så 4408 er flettet. Prøven var grøn første gang (ingen rød før, fordi intet var galt).
Grønne e2e: ugereview-skaerm-4405, fremgangsrapport-4408, fremgangsrapport-mangler-4409. bundleStoerrelse grøn.
