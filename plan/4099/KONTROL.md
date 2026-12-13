PASS
Kontrol af ordre 4099 (gren kost-husstand-4099, commit 29f55fd2). Ingen kode ændret, ingen skrivende git, intet netkald.

1. DESIGN.md: 39 linjer. Dækker tovejs samtykke (invitér, acceptér, afvis, forlad), hvad der deles (godkendte uger, dagens kcal og protein) og ikke deles (vægt, readiness, træning, coachnoter), coach uændret, fælles indkøb ved genbrug og skjult side uden tabel. OK.

2. Migration (238 linjer), læst kritisk:
- RLS på alle tre nye tabeller. authenticated har kun select; ingen insert/update/delete-politikker eller grants. Skrivning kun via inviter, accepter, afvis, forlad (security definer).
- Alle security definer-funktioner har search_path tom og fuldt kvalificerede navne. execute er trukket fra public og anon. ny_kode er ikke tilgængelig for authenticated.
- Læseregler bruger kun accepterede medlemmer (min_husstand kræver status accepteret). Åben invitation giver ingen data, og forladt ser intet. ser() kræver begge accepterede i samme husstand.
- Nye kostplan-regler er kun select, kun status godkendt (versions kræver også en godkendelse). De er ekstra permissive regler; coachens eksisterende regler er ikke ændret. athletes og meal_logs får ingen ny politik. Dagstal giver kun summer for i dag plus/minus én dag.
- Bemærkning, ikke fejl: en invitation uden e-mail kan accepteres af enhver med koden (8 tegn, 14 dages udløb, én brug). Det er bevidst design. Modtageren ser fra_navn og kode på en åben invitation til sin e-mail, ikke mere.

3. Prøver: 11 af 11 grønne (3 filer, ca. 7 s). PGlite-prøverne beviser:
- accepteret ser den andens godkendte uge, versioner, godkendelser og dagens sum, men ikke forslag, ikke gamle dage, ikke athletes-rækken, ikke enkelte meal_logs
- åben invitation ser intet i nogen retning
- forladt ser intet, og A mister også synet af B
- fremmed ser intet (heller ikke husstandstabeller), kan ikke acceptere e-mail-invitation, ikke skrive direkte, og anon kan intet
- coachen er uændret
Svaghed: athletes og meal_logs er stubbede fixtures med enkle politikker, ikke produktionens. Det er rimeligt, fordi migrationen ikke rører dem. Selve kostplan_v1-reglerne er de rigtige (fra udkastet).

4. Skærmbilleder: faelles-aaben viser to prøvebrugere (A og B) med dagens kcal og protein, invitation og kode, og en fælles liste efter afdeling (Mejeri, Kød og fisk, Kolonial) i pakninger ("4 pk Skyr naturel 1 kg (planen bruger 3675 g)") med hvem og Print. faelles-lukket viser kortet med "Åbn Fælles". uden-tabel-kost viser Kost uden noget Fælles-kort i den synlige del. Billedet er afskåret nederst, så fraværet er bevist af den grønne prøve "uden husstandens tabel vises Fælles ikke". Kun prøvenavne.

5. Kode: Entropi2Kost.mjs ændret med 1 import og 1 element (KostFaelles efter kostdagen); ellers uændret. git diff --stat HEAD~1 viser 10 filer, ingen AthleteView og ingen Dashboard. Ingen ny regnemodel: faellesIndkoeb.mjs bruger bygIndkoeb og PAKNINGER fra husstand/indkoeb.mjs, afdelingFor og AFDELINGER fra realisme.mjs, og medlemmernes gram fra sumApprovedShopping. Gramvarer uden pakning lægges kun sammen og vises i gram.

Ikke kontrolleret: migrationen er ikke kørt mod produktion (kræver Marc).
