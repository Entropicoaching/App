KONTROL PASS

Ordre 4026, gren atlet-mig-tekst-4026, commit 88ea1f51.

1. ProfilePage.mjs: teksten 'Log ud ligger under Mere nederst på skærmen.' erstatter 'Log ud findes i kontomenuen ⋯.'. OK.
2. ProfileGoalsView.mjs: teksten 'Dine mål gemmes på denne telefon. Vil du have din coach med, så skriv dem i Beskeder.' erstatter den gamle label. OK.
3. Ingen logik eller lagring ændret: de to mjs-filer har hver kun én linje ændret (en h('p') streng). Resten er prøver (ny migTekst4026.test.mjs, to opdaterede asserts i profileGoalsView.test.mjs). OK.
4. Filer rørt: kun src/entropi2/profile (2 kilde, 2 prøver) og plan/4026/mig-390.png. Intet uden for grænsen. OK.

Prøver kørt (kun de fire angivne filer): 18 tests, 18 pass, 0 fail.
Ingen kode rettet, ingen vinduer, ingen push.
