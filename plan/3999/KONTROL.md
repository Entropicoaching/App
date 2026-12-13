KONTROL PASS

Ordre 3999, commit 757084f8 oven paa f1ec07c3. Kontrolleret uden at rette kode.

1) BeskederTab.jsx: "Læst af coach" vises kun naar isMe, msg.id er id paa atletens seneste besked i det aktive spor (shown filtreret paa msgTrack) og read_by_coach === true. Ellers intet. Dækket af prøver (seneste, ikke aabnet, ingen data, coachens besked, spor).
2) laestStatus.mjs har LAEST_AF_COACH ('Læst af coach') og LAEST_AF_ATLETEN ('Læst af atleten'). checkinSetTekst bruger nu Læst af atleten; kostSetTekst og LAEST/IKKE_LAEST er uaendret (Set kun om kostugen). Prøve 3976 er tilpasset (fjernede 'af atleten' fra forbudt-listen), ingen svækkelse ud over det.
3) Diff rører kun BeskederTab.jsx, laestStatus.mjs, tre prøvefiler og plan/3999/beskeder-390.png. VideoReviewModal.jsx, ClaudeWeek.mjs, AthleteView.jsx, Dashboard.jsx og src/entropi2/kostplan er urørt.
4) Ingen atletnavne eller nøgler i diffen (syntetiske data: 'synthetic', 'Syntetisk ...').

Prøver (de fem angivne filer): 20 tests, 20 pass, 0 fail. Hele suiten ikke kørt (allerede grøn, 2905).
