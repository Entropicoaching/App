# 4155: sætlog uden net (mock, 390 px)

Prøve: `e2e/saet-uden-net-4155.spec.mjs` (kør: `E2E_VITE_PORT=5455 E2E_MOCK_PORT=8955 VITE_SUPABASE_URL=http://127.0.0.1:8955 node e2e/saet-uden-net-4155.spec.mjs`).
Opdigtet testatlet fra e2e/fixtures.mjs, pas Dag 1 Squat med 4 sæt.

## Før (samlegren h, 01482a15)
- Passet åbnes, nettet slukkes, sæt 1 logges. Sæt 1 lægges rigtigt i telefonens kø (`entropi_offline_sets:<id>`).
- Derefter står passet fast på "Sæt 1 af 4". Knappen hedder "Venter på net", og sæt 2 og 3 kan ikke logges, før nettet er tilbage. En atlet i et center uden dækning kan altså kun gemme ét sæt.
- Skærmbillede: `foer-saet2-laast-uden-net.png`.
- Årsag: `sessionModel.mjs` valgte næste sæt ud fra bekræftede sæt alene, og et sæt i køen talte ikke med. Et sæt i køen rullede også sættene bag sig tilbage.

## Efter (gren atlet-saetlog-uden-net-4155)
1. Nettet slukkes, tre sæt logges i træk. Passet går videre til "Sæt 4 af 4". Under sætlinjen står "3 sæt venter på net. De er gemt på telefonen og sendes, når der er net igen." Intet når serveren, tre poster ligger i køen. (`efter-offline-tre-saet.png`)
2. Kold genindlæsning helt uden net: Hjem viser "Programmet er ikke tilgængeligt" (kendt fra ordre 4106, Marcs valg, Hjem ejes af 4152). Passet kan ikke åbnes, men de tre sæt ligger stadig i køen. (`efter-genindlaest-helt-uden-net.png`)
3. Genindlæsning med svagt net (planen kan læses, sæt kan ikke sendes): passet åbner på "Sæt 4 af 4" med "3 sæt venter på net". (`efter-genindlaest-svagt-net.png`)
4. Nettet tændes: de tre sæt sendes i rækkefølge 1, 2, 3, præcis én række hver, tre forskellige id. Mærket forsvinder. En ny genindlæsning sender intet igen. (`efter-nettet-tilbage.png`)
5. Ingen vandret rulning ved 390 px.

Bemærk: i dev-serveren kan siden ikke hentes, når hele browseren er offline (ingen service worker). Derfor simulerer prøven en telefon, der melder offline (navigator.onLine) med siden fra cache, og afbryder kald til Supabase.

## Hvad der er ændret
- `src/entropi2/session/sessionModel.mjs`: sæt i telefonens kø tæller som klaret for valget af næste sæt (ikke som bekræftet: tælling, vurdering af passet og opsummering bruger stadig kun serverens rækker). Et sæt i køen ruller ikke længere sættene bag sig tilbage; de lægges i køen efter det. Spring over uden net virker som før. Er passets sidste sæt kun i køen, venter passet på det som før (ordre 3086) i stedet for at vise opsummeringen; mærket viser antallet.
- `src/entropi2/session/sessionView.mjs`: mærket "N sæt venter på net" under sætlinjen og i opsummeringen.
- Køen selv (`offlineSetQueue.js`, `sessionSetSave.mjs`, `flushOfflineSets` i `saetSkrivning.js`) var allerede den rigtige: klient-id før første forsøg, 23505 tæller som gemt, én runde ad gangen, rækkefølge efter logningstid. Den er ikke ændret. Kostens kø (`maaltidKoe.mjs`) bruger samme mønster og blev ikke importeret, da sætkøen allerede findes.

## Prøver
- Nye enhedsprøver: `src/entropi2/session/saetKoe4155.test.mjs` (7): tre sæt i træk uden net, synligt mærke, genindlæsning, én afsendelse i rækkefølge ved to samtidige runder, tabt svar uden dublet, serverfejl holder køen i orden, intet bekræftet uden net. 6 af 7 røde før (`enhed-roed-foer.log`), 7 grønne efter.
- Ændrede ældre prøver, fordi de krævede den gamle lås: `sessionOffline.test.mjs` (2 prøver), `sessionQuickSet.test.mjs` (1), `saetUdenNet3864.test.mjs` (1). De beholder kravene om bevarede tal, ingen dublet og ikke bekræftet.
- e2e: `e2e-efter.log`, GRØN.

## Suite
- Før: 2903 prøvefiler, 0 røde (cache).
- Første kørsel efter cad2a52c: 4 røde i src/entropi2/home/homePendingSets.test.mjs (sidste sæt i køen gav opsummering). Rettet i næste commit, så passet venter på sit sidste sæt som før.
- Efter ea63d408 (kørt 14. dec.): 2903 prøvefiler, 5 røde, alle i src/dashboard (analyseConclusion, analyseConclusionHistory, analyseMissingData). De samme 5 er røde på grundlaget 01482a15 kørt samme dag, så de kommer af datoskiftet, ikke af denne gren. Ingen røde i session, home eller athlete. Se suite-efter-kort.log.
