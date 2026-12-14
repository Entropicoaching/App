KONTROL 4157: PASS

Separat kontrol af commit 87399d00 (gren adgang-ny-atlet-4157) mod f6f924ad. Kun headless, ingen src/e2e-ændringer.

## Kodegennemgang
- Diffen rører kun Auth.jsx, SetNewPassword.jsx, adgangLink.mjs (ny), rolleopslagsblokken i onAuthStateChange i App.jsx, to nye prøvefiler og to nye e2e-filer. Ingen RPC, RLS, migration, nøgler eller atletnavne.
- App.jsx: uret (15 s) og catch kalder opslagFejlede, som kun sætter fejlskærm hvis loadingRef stadig er sand og bruger og generation er uændrede. Et opslag der lykkes (loading falsk) kan derfor ikke blive overskrevet af uret. Uret ryddes ved nyt login og ved oprydning. Intet fund.
- Auth.jsx: linkfejl læses ved modulstart og vises kun én gang; adressen ryddes. Konto-findes-detektion (user already registered eller tom identities uden session) er afgrænset til signup. Invitation fjernes først når der er session. Intet fund.
- SetNewPassword.jsx: straks besked ved linkfejl, ellers efter 10 s uden session; ready vinder altid (!ready-tjek), så et lykkedes link kan ikke få fejlbesked.
- Lille bemærkning (ikke fejl): linkFejl behandler enhver error=access_denied som "udløbet eller brugt"; acceptabel tekst. "Prøv igen" uden eget ur er allerede noteret i ADGANG.md.

## Kørt
1. node --test (adgangLink, rolleopslagNyAtlet4157, appUdenNetAabning4010, claimUdenKobling): 17 af 17 grønne.
2. e2e/adgang-ny-atlet-4157.spec.mjs (5291/8991): OK. Log: plan/4157/kontrol-e2e-ny.log. Billeder i kontrol-efter/4157-1 til 4157-9.
3. Gamle veje, alle OK: ny-klient-invitation-link-2752, ny-klient-glemt-kode-2749, ny-atlet-ikke-koblet-4027 (5292/8994). Logs: plan/4157/kontrol-e2e-*.log.
4. Skærmbilleder 390 x 844 med plan/4157/kontrol-skaerm.mjs (før: 5293/8995, efter: 5294/8996).

## Billeder og forskel
Før: plan/4157/kontrol-foer/, efter: plan/4157/kontrol-efter/ (a-udloebet-link.png, b-glemt-kode.png, c-udloebet-nulstilling.png).
- a: før en tavs loginside; efter en rød besked "Linket er udløbet eller allerede brugt..." over Log ind.
- b: før en grøn linje over uændret formular; efter en kvittering "Tjek din mail" med mailen, spamråd, "Tilbage til log ind" og "Send linket igen".
- c: før "Bekræfter linket..." for evigt (også efter 12 s); efter besked og knappen "Tilbage til log ind".

## Oprydning
Ingen lyttende vite/mock-porte tilbage (tjekket med netstat); browsere lukket af scripts.
Fund der giver FAIL: ingen.
