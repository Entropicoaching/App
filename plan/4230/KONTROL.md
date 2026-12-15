KONTROL 4230: PASS

- Diff mod origin/main: 4 filer, 357 tilføjelser, 0 slettede (CoachScreen.mjs +11, venterOverblik4230.mjs ny, prøve og e2e-spec ny). Ingen coach_push/coachPush*-fil, ingen migration, ingen nye tabeller. Ny kode læser kun: select på meal_logs (athlete_id,date) og weight_logs (athlete_id,logged_at) med in/gte/limit; ingen insert/update/upsert/delete/rpc.
- `node --test src/entropi2/coach/venterOverblik4230.test.mjs`: 6 tests, 6 pass, 0 fail.
- `node --test --test-concurrency=2 src/entropi2/coach/*.test.mjs`: 618 tests, 618 pass, 0 fail (19 s).
- E2E mock 390 px (E2E_VITE_PORT=5231 E2E_MOCK_PORT=8931): GRØN. Skærmbilleder set med Read:
  - 01-forside: de fire kategorier (1 ulæst besked, 1 video til feedback, 1 check-in med smerte 6/10, 1 uden kost eller vægt i 4 dage) står læseligt, intet overløb, ingen afskåret tekst. Smerte viser tallet. Overskrifter er centreret og knapper venstrestillet: kosmetisk, ikke fejl.
  - 02-kost og 03-oversigt: lander i atletens profil med fanen Kost & mål hhv. Oversigt aktiv (indhold viser "Indlæser..." i billedet, fanen er rigtig).
  - 04-video: åbner Gennemgå måling med svarfelt og send; der står "Invalid Date" i videoens metalinje. Det er mockens syntetiske videodata i den eksisterende videovisning, ikke den nye kode (ikke rørt i diffen).
  - 05-samtale: Beskeder-fanen med den ulæste besked og videoen.
- Tom forside: prøven "4230: tomme kategorier vises ikke, og uden noget venter står blokken ikke" er grøn (venterKategorier({}) = [], VenterOverblik returnerer null, ingen data-coach-venter-overblik i html).
- Modprøve (node -e-lignende kørsel mod eksporterne, ingen filer i repoet):
  - Smerte 4 giver ingen kategori; smerte 5 giver kategorien "smerte" (grænse 5, som check-in-linjen).
  - Kostatlet A med log i vinduet (harLog) vises ikke; kostatlet B uden log vises. stilleFra('2026-12-15') = 2026-12-12 (4 kalenderdage). Atlet uden kostPakke vises ikke.
