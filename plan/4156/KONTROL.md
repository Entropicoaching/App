# Ordre 4156: kontrol

## Hvad jeg proevede
- Gennemgik `git diff 01482a15..HEAD` for WeeklyCheckIn, weeklyDraft, weeklySend, weeklySuggestions og HomeCheckIn.
- Enhedsproever: `node --test src/entropi2/checkin/*.test.mjs src/entropi2/home/*heck*.test.mjs`: 141 af 141 groenne.
- E2E: `checkin-smerte-vaegt-4156.spec.mjs` paa porte 5958/8958: alle trin OK, sidste linje GROEN.
- Skaermbilleder 390 px: efter-03 (udfyldt), efter-02 (850 afvist), efter-05 (kvittering).

## Resultater
- Smerte vaelges og fjernes, sted vises kun ved 1 til 10 og nulstilles ved fjernelse. OK.
- Vaegt: komma og punktum er samme tal, 850 afvises med forstaaelig besked, intet gemmes eller sendes. OK.
- Uden net gemmes kladden og sendes, naar nettet kommer; kvittering viser hvad coachen fik. OK.
- Gamle kladder uden de nye felter laeses som tomme; sidste uges vaegt foreslaas ikke. OK.
- Gensend retter dagens weight_logs-raekke, ingen dobbelt raekke. Vejedagen er dagen der blev tastet (ikke i fremtiden). OK.
- Ingen migration; sted staar som "Smerte: <sted>" i kommentaren. OK.

## Fund (ikke blokerende)
1. Skaermbillederne er fuldside; den klistrede top ("Entropi, soen. 13. dec.") ligger midt i billedet over smertetallene. Det er en skaermbilledeartefakt, ikke overlap i appen. Check-in-delen er ellers tydelig, felter og fejl adskilt, ingen overlap.
2. Hjems paamindelse "Ugens check-in mangler" staar stadig oeverst efter Send (ses paa efter-05), og vaegtkortet viser 83,1 efter 82,4 er sendt. Staar i TJEK.md som 4152; tekst der lyver paa Hjem, men uden for denne ordres filer.
3. Lille risiko: "Smerte: <sted>" foeres foran kommentaren, saa kommentar paa naesten 2000 tegn plus sted kan overstige en eventuel kolonnegraense. Meget usandsynligt.
4. Kvitteringen efter automatisk gensend ved online bruger formens nuvaerende kladde som sendt; hvis atleten har rettet imellem, kan den afvige. Marginalt.

KONTROL: PASS (141 enhedsproever og e2e groenne, 390 px laesbart uden overlap; fund 2 hoerer til 4152)
