PASS

Kontrol af commit 2c1ae0c4 (gren coach-foelg-op-tabel-4107). Ingen kode rørt, ingen migration kørt.

Prøver (node --test, begge filer): 7 af 7 grønne, 0 fejl.
- coachFoelgOp4107.rls.test.mjs: PGlite-beviset grønt (coach A egne rækker, coach B ser/retter/sletter intet, atlet og anon intet).
- foelgOpTabel4107.test.mjs: to enheder ser samme Følg op og samme "set til"; engangsflytning; uden tabel uændret; CoachScreen giver klienten videre.
- roed-foer.txt viser prøven rød mod gammel kode (manglende eksport).

Migration:
- RLS slået til, revoke fra public/anon/authenticated, grant kun til authenticated. Ny tabel, ingen ændring af eksisterende tabeller.
- Politikker for select, insert, update, delete bundet til (select auth.uid()). Insert og update kræver coach_id = auth.uid() samt, for foelg_op, at atleten er coachens egen (athletes.coach_id findes i andre migrationer), og for set_til nøglen 'sidst'. Bevist: ikke i andens navn, ikke på andens atlet, ikke ukendt art/nøgle.
- Upsert on_conflict (coach_id,art,noegle) matcher primærnøglen; prøven kører samme insert ... on conflict do update som PostgREST med de givne grants.

Klientkode:
- Læsefejl eller manglende tabel giver null, intet skrives, localStorage som før. Skrivefejl giver synlig fejltekst og retry.
- Engangsflytning: markeres flyttet pr. coach, springer marks over som tabellen har, én række ad gangen.
- useEffect afhænger af [on, coachId, client, runde]; runde stiger kun ved bevidst retry, ingen løkke. Siden sidst har pr. åbning-cache og ventende-map.
- CoachScreen sender client: props.notesClient. coachId kommer fra props.readContext.coachId, som Dashboard sætter til session?.user?.id (Dashboard.jsx linje 425), altså auth-brugerens id.
- Ingen atletnavne eller rigtige data i prøverne (syntetiske id'er).

Bemærkninger uden FAIL:
- Når tabellen findes, men "set til" for en ny coach er tom og coachen ikke har atleter, afvises set_til-skrivningen af RLS; fejlen sluges (gemSidstDb returnerer false), og browseren er stadig cache. Harmløst.
- Migrationen er ikke kørt; kræver Marc.
