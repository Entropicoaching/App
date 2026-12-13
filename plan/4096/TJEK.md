# TJEK 4096: 6 røde prøver i scripts/kostplan (på kost-coach-samlet-20261213-f, ecfaf493)
Fælles årsag: alle seks stopper i lav-uge.mjs tjekDagMod med "dagen når kun X af Y kcal med lofterne". Prøverne er grønne på 729d927b^ (33 af 33) og røde efter 729d927b (ordre 3227, 7. dec.), som i src/entropi2/kostplan/generator/index.mjs kun tager justeringen, når også fedt og kulhydrat er inden for tolerancen.
Prøvernes indgang var carb 300 / fat 75 (kun 26 % fedt ved 2600 kcal), men menuerne (æg, laks, nødder, skyr, olie) bærer ca. 30 % fedt. Før 3227 skubbede justeringen fedt og kulhydrat ud af tolerancen uden at nogen så det; nu gør den det ikke, og lofterne (300 g, 15 g olie, 450 g) rækker ikke til kcal.
Dom for alle seks: GAMMEL PRØVE (urealistisk makroindgang), ikke fejl i koden. 3227 er bevidst og har egne prøver i src. Ingen kodeændring.

1. lav-uge-stop2392: "2392 stop 3: puljen i lav-uge er appens fordelDag" (2800 kcal): gammel prøve, carb/fat nu udregnet fra kcal.
2. lav-uge: "2362 stop 7: ingen måltid over 450 g ..." (2600): gammel prøve, samme rettelse.
3. lav-uge: "ugen med lofter giver kompakt SQL med --fri 15 ...": gammel prøve.
4. lav-uge: "2385: uden fri vises kun de byggede gram": gammel prøve.
5. lav-uge: "2385: med fri 15 viser udskriften byggede og skalerede gram": gammel prøve.
6. send-uge: "lav-uge -> skriv-forslag --send ..." (2800 kcal, protein 180): gammel prøve; carb 330/fat 80 blev carb 305/fat 95.

Rettelse: hjælperen fedtG(kcal, protein) i lav-uge.test.mjs og lav-uge-stop2392.test.mjs (fedt = 30 % af kcal, rundet til 5 g, kulhydrat resten); fast carb 305 / fat 95 i send-uge.test.mjs. Prøverne tjekker som før gram, lofter, 5 % og SQL.
Bemærkning til Marc/Dhurva: med rigtig kostplan skal carb/fat i uge-ind.json passe til menuen (ca. 30 % fedt), ellers stopper lav-uge med "dagen når kun ... med lofterne". Stopbeskeden nævner ikke makroårsagen; ændring af den er uden for ordren (kun prøver må ændres).
Resultat: scripts/kostplan 44 af 44 grønne (før 38 grønne, 6 røde).
