KONTROL PASS
Ordre 4170, commit 2edc1686 oven på 50ef2e06. Ændringen er læst, prøverne er kørt, skærmbilleder og logs er set.

1. Korrekthed OK. faellesKlient.mjs:83-91: lytteren kaldes først efter at kald() er lykkedes (kald kaster ved rpc-fejl, linje 55), så en fejlet rpc udløser ingen genlæsning. Lyttere kaldes i try/catch over en kopi af sættet.
2. Afmelding OK. ApprovedPlanShopping.mjs:34-37: stopFaelles() kaldes i cleanup sammen med active=false og dispose. Det virker under StrictMode, og prøven kører i StrictMode og kræver ingen console.error-advarsler ved unmount.
3. Kun samme client OK. ApprovedPlanShopping.mjs:34 tjekker c === client og active.
4. Race OK. Genlæsningen går gennem controller.load, som tager ++token (approvedShoppingController.mjs:45) og afviser forældede svar (linje 55 m.fl.). dispose() tæller token op (linje 188), så sent svar efter unmount slettes.
5. Kun husstand=true abonnerer (ApprovedPlanShopping.mjs:34); ellers en tom no-op. Andre kaldere er uændrede. KostFamilie.mjs er ikke ændret. Ingen AthleteView- eller Dashboard-filer er rørt (git diff --stat).
6. Mangler husstandens tabel (prod før 4150) er listen som før. Prøve nr. 2 viser Linser 450 g før og efter valg og ingen note. Ingen ny tabel og ingen migration i diffen.
7. Prøver: node --test på de tre mønstre gav 92 tests, 92 pass, 0 fail (inkl. PGlite 4099 og 4150).
8. Skærmbilleder: før viser Kyllingebryst 1260 g uden note. Efter viser 1080 g og noten om fælles aftensmad (Ris 1800 g, Broccoli 1080 g). Skyr 2100 g er uændret.
9. e2e: e2e-foer.log slutter med "Personlig liste: egen aftensmad står stadig på listen: Kyllingebryst: 1260 g", og det er forventet, fordi gammel kode læser ikke igen uden knap. e2e-efter.log: noteEgen udfyldt, kyllingEgen 1080 g, sidefejl [], bredde 390/1280 uden vandret scroll. Scriptet trykker ikke længere på "Hent indkøbsgrundlag igen" (e2e/kost-familie-4150.skaerm.mjs:190).
10. Data: kun syntetiske navne (Prøvebruger A/B, Lille, hh-bolognese). Ingen atletnavne, rigtige data eller nøgler fundet i diffen.
11. Bemærkning, ikke fejl: lytterlisten er modul-global og i hukommelsen. Genlæsning sker kun, når valget sker i samme klient. Et valg fra en anden enhed giver stadig ikke straksopdatering (uden for ordren).
