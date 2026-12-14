# 4150 Husstand til familier (bygger på 4099)

Marc 13. dec. ca. 12:30: "vi skal have lavet en par/familie funktion i appen ... så bliver appen lige pludselig noget med værdi for mange flere potentielle brugere". Ca. 12:40: "har en potentiel familie der gerne vil have kostprogram, så der vil jeg gerne kunne tilbyde appen".

## Hvad en familie kan (når migrationerne fra 4099 og 4150 er kørt)
1. Fælles aftensmad, egen portion: et aktivt medlem vælger en ret fra husstandsopskrifterne til en dato. Alle i husstanden ser "Aftensmad: [ret]" og gram pr. person. Portionen skaleres med husstandsplanens egen `portion()` (samme som scripts/kostplan/opskrift-uge.mjs) til medlemmets kcal- og proteinmål gange aftensmadens andel af dagen (28 % kcal, 25 % protein, samme FORDELING som opskrift-uge). Ingen ny regnemodel.
2. Børneprofiler uden login: navn eller kælenavn, alder (0 til 17) og portion som andel af grundportionen (fx 0,5) eller som kcal- og proteinmål. Profilen har ingen konto og ses kun af husstandens medlemmer. Coachen ser den ikke.
3. Fælles allergier og "kan ikke lide": hvert medlem og hver børneprofil kan have allergier (faste nøgler: mælk, gluten, æg, fisk, skaldyr, nødder, jordnødder, soja, sesam, selleri, sennep) og ord for ting, de ikke kan lide. Fælles retter undgår alle medlemmers allergener (hårdt filter) og alle "kan ikke lide" (vises som fravalgt med grund). Egne måltider fra coachen røres ikke.
4. Budget: ét ugebudget for husstanden. Listen viser "x kr af y kr", hvor x er de kr, husstanden selv har skrevet på afkrydsede linjer, plus et vejledende skøn for linjer uden pris (samme vejledende priser som opskrift-uge).
5. Afkrydsning: linjerne på den fælles indkøbsliste kan krydses af med valgfri pris. Krydset gemmes i databasen pr. husstand, uge og linje, så alle medlemmer ser det. Listen læses igen hvert 20. sekund, mens den er åben, og med knappen "Opdatér".

## Hvem må hvad
- Kun accepterede medlemmer (4099) ser og skriver husstandens profiler, måltider, kryds og budget. Al skrivning går gennem funktioner med security definer; direkte insert, update og delete afvises.
- Et medlem retter kun sit eget mål og sine egne allergier. Børneprofiler kan rettes af alle husstandens medlemmer.
- Coach, anon og fremmede ser intet. Den forladte ser intet.

## Database (supabase/migrations/20261213170000_kost_husstand_familie.sql, køres af Marc efter 4099's)
- `kost_husstand_v1.budget_kr` (ny kolonne).
- `kost_husstand_medlem_v1`: `kcal_maal`, `protein_maal`, `allergier text[]`, `ikke_lide text[]` (nye kolonner). Mål udfyldes af medlemmet selv; sendes null, kopieres coachens `athletes.kcal_target` og `protein_target`.
- Nye tabeller: `kost_husstand_profil_v1` (børn), `kost_husstand_maaltid_v1` (fælles måltid pr. dato og plads), `kost_husstand_kryds_v1` (kryds og pris pr. uge og linje).
- Funktioner: `kost_husstand_v1_saet_budget`, `_saet_medlem`, `_profil_gem`, `_profil_slet`, `_vaelg_maaltid`, `_kryds`.
- Prøver i PGlite: src/entropi2/kostplan/faelles/husstandFamilie.rls.test.mjs.

## Appen
- Alt ligger i Kost, Fælles (KostFaelles.mjs). Uden 4150's tabeller vises de nye dele ikke (probe på kost_husstand_profil_v1); uden 4099's tabel vises intet.
- Nye moduler: faellesMaaltid.mjs (portioner og filtre), praeferencer.mjs (allergener og vejledende priser, samme lister som opskrift-uge.mjs).
- Fælles aftensmad lægges på den fælles indkøbsliste som egen person "Fælles aftensmad". Egne aftensmåltider fra kostugen de dage står stadig på listen (indkøbslæsningen giver kun ugens sum); det står på listen.
