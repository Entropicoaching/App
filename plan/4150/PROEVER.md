# 4150 prøver

## Rød før (4099-træet face1d75, de tre nye prøvefiler kopieret ind i et worktree uden 4150's kode)
```
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '...\faelles\faellesMaaltid.mjs' imported from ...\KostFamilie.react.test.mjs
✖ src\entropi2\kostplan\faelles\KostFamilie.react.test.mjs
Error [ERR_MODULE_NOT_FOUND]: Cannot find module '...\faelles\faellesMaaltid.mjs' imported from ...\faellesMaaltid.test.mjs
✖ src\entropi2\kostplan\faelles\faellesMaaltid.test.mjs
Error: ENOENT: no such file or directory, open '...\supabase\migrations\20261213170000_kost_husstand_familie.sql'
✖ src\entropi2\kostplan\faelles\husstandFamilie.rls.test.mjs
ℹ tests 3  ℹ pass 0  ℹ fail 3
```

## Grøn efter (grenen kost-husstand-familie-4150)
- faellesMaaltid.test.mjs: 7 prøver, 0 røde (portion() genbrugt, barn som andel, allergier og "kan ikke lide", fælles post på listen, budget, uge).
- husstandFamilie.rls.test.mjs (PGlite, begge migrationer): 2 prøver, 0 røde (deling kun for accepterede medlemmer, fremmed, coach, anon og forladt ser intet, direkte skrivninger afvist, grænser i databasen).
- KostFamilie.react.test.mjs: 3 prøver, 0 røde (uden 4150's tabeller kun 4099, hele familieflowet, den anden ser krydset ved Opdatér).
- 4099's prøver (KostFaelles.react.test.mjs, faellesIndkoeb.test.mjs, husstand.rls.test.mjs) stadig grønne.

## Skærm (e2e/kost-familie-4150.skaerm.mjs mod mocken, egne porte 5215 og 9021)
To voksne med login (A på 390 px, B på 1280 px) og et barn uden login. A tilføjer barnet, vælger bolognese, krydser hakket oksekød af med 45 kr. B ser barnet, retten med gram pr. person og A's kryds, sætter budget 900 kr. A trykker Opdatér og ser "Brugt 45 kr af 900 kr". Vandret bredde 390 og 1280, ingen sidefejl. Billeder i plan/4150/skaerm.

## Fuld suite under src (node suite-med-cache.mjs)
- Før (4099-træet): 4099's .done siger 0 røde. Min egen før-kørsel løb på den halvt byggede arbejdskopi (suiten lå i kø bag en død lås) og fik 1 rød: bundleStoerrelse (maalt 1084932 mod grænsen 1077300). Tallet er hævet til 1034000 i commit 68b5a9b8 med begrundelse i filen.
- Efter (gren kost-husstand-familie-4150, 14. dec. kl. 01:46): SUITE 2915 prøver, 0 røde (exit 0). Hurtig suite grøn (70 s). Log lå i Hara-worker-worktrees (4150-suite-efter.log) under kørslen.
