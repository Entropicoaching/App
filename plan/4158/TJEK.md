# 4158: tjek af overlap
- Grenene for 4150, 4151, 4152 fandtes ikke på origin ved start (git ls-remote kl. ca. 15:15). Intet at bygge udenom.
- Rettede filer: src/athlete/BundNav.jsx (fanelisten), src/entropi2/kostplan/atlet/KostIDag.mjs (eksisterende fil, kostloggens søgefelt og Egne tal), src/entropi2/kostplan/atlet/kostIDag.react.test.mjs (1918-prøven skrevet om til den nye vej), src/bundleStoerrelse.test.js (samletGzipJs med målt tal), nye: src/athlete/bundNavKostForklaring4158.test.mjs, e2e/kost-uden-pakke-egne-tal-4158.spec.mjs.
- Ikke rørt: AthleteView, Dashboard, Fælles, husstand, nye kostplanfiler, Hjem, e2e/fixtures.mjs.
- Mulig flettekonflikt: 4150 kan tilføje Fælles i NAV_ITEMS eller BundNav. Min ændring ligger kun i Mere-listen mellem more.map og KONTO_PUNKTER.
- bundleStoerrelse.test.js: samletGzipJs 1034000 til 1035000 (før 1085098, efter 1085764). Andre ordrer, der hæver samme tal, giver en enkel konflikt; tag det højeste målte tal ved fletning.
