KONTROL PASS

Ordre 4011, gren coach-pas-regel-4011 (4 commits over ecfaf493). Uafhængig kontrol.

Kørt:
- node --test src/dashboard/hubPasKlaret4011.test.mjs: 4 af 4 grønne.
- node --test src/coachRyd2.test.js src/coachRyd.test.js: 16 af 16 grønne.
- Hele suiten er ikke kørt (som aftalt).
- Skærmbillede taget (mock, Playwright, egne porte 5411/8911, 1280 px, ét pas med 4 sæt, 1 sæt logget): kort-1280.png viser "Pas klaret 0 af 1 · Påbegyndt 1 · 1 sæt". Scriptet skaerm4011.mjs ligger i samme mappe (kun e2e-hjælpefiler brugt, ingen kildefiler ændret).

Fund (ingen blokerende):
- Reglen følger weekSessions (klaret og mindst ét bekræftet), Påbegyndt = pas med mindst ét bekræftet sæt, sæt = sum af bekræftede. Rigtigt.
- Manglende data (dataMissing, intet planlagt, pas uden plan, fejl, tom uge) giver null, og kortet viser "– af N / henter pas" uden opdigtede tal.
- Dashboard.jsx, laesninger.js, weekSummary.mjs urørte. Ændringerne i coachRyd*BaseHubTab.txt, bundleStoerrelse.test.js (dashboardGzip 160600 til 160800, begrundet) og coachRyd2.test.js følger kun det nye kort.
- Mindre bemærkninger: hentPasKlaret vælger sidste række i weeks uden .order (i praksis højst én uge i vinduet start_date mellem i dag minus 6 og i dag; sikrere med order på start_date). Ved vedvarende fejl står "henter pas" i stedet for en fejltekst. Begge er ikke fejl mod ordren.
