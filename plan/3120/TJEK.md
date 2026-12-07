# 3120 e2e foerste-uge-dato-3050 groen alle ugedage

Aarsag: proevefejl, ikke appfejl. Naar coachens "+ Ny uge" starter ugen i dag (mandag), aabner programfanen ugen af sig selv
(aria-expanded=true paa "UGE 1"). Spec'ens tryk paa "UGE 1" lukkede den, saa "+ Tilfoej traening" forsvandt (linje 44, 9 s timeout).
Samme fejl rammer ny-klient-helt-pas-2701 om mandagen (set, ikke rettet her).

Rettelse (kun e2e/foerste-uge-dato-3050.spec.mjs): spec'en saetter selv uret (page.clock, E2E_DAG 0-6, uge 50 2026, standard mandag),
trykker kun paa ugeraekken, hvis den er lukket, og bruger det faste ur i stedet for node-datoen.
Ingen src-aendring, ingen fuld suite, ingen kontrol (kun spec).

Foer: mandag ROED (reproduceret i dag, mandag 7. dec., paa main + 3050-grenen). De andre seks dage blev ikke koert foer.
Efter: mandag til soendag (E2E_DAG=0..6) alle OK, "Mandag 14. dec. / Din foerste uge starter mandag 14. dec.".
Bemaerk: 3050-grenen (foerste-uge-dato-3050) var ikke flettet i origin/main; den er flettet ind i denne gren (konflikt i AthleteHome.mjs loest,
meetEntry fra 2981 og kommende-dato fra 3050 beholdt begge).
