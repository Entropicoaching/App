PASS

Kontrol af ordre 4155 (commit cad2a52c, forælder 01482a15). Ikke skrevet af kontrollen.

## Kørt
- Enhedsprøver (saetKoe4155, sessionOffline, sessionQuickSet, saetUdenNet3864, sessionSkip.react): 36 af 36 grønne.
- e2e `saet-uden-net-4155.spec.mjs` (porte 5466/8966): GRØN. Tre sæt uden net ligger i køen, intet når mocken, kold genindlæsning uden net bevarer køen, svagt net viser "Sæt 4 af 4" og "3 sæt venter på net", efter net kommer præcis tre rækker med tre forskellige id i rækkefølge, ny genindlæsning sender intet, ingen vandret rulning ved 390 px.

## Diff-vurdering
- Bekræftet: `waitingForNet` bruges kun til valg af næste sæt (`handled`). `done`, vurdering og opsummering bruger stadig `logs`/serverrækker. Prøverne hævder done 0 / ikke bekræftet og ingen vurdering for køsæt.
- Dobbelt afsendelse: køen (`offlineSetQueue`, `sessionSetSave`, `flushOfflineSets`) er urørt. Ændringen i sessionModel gør kun, at sæt bag et kø-sæt ikke rulles tilbage. Prøven med to samtidige runder og e2e viser én række pr. sæt.
- Ældre prøver: ændringerne er bevidste (låsen er væk). Kravene om bevarede tal, ingen dublet, ikke bekræftet og ingen skrivning af køens sæt er bevaret; sessionQuickSet tilføjer endda et tjek af, at kun sæt 2 skrives bagefter.
- Grænser: AthleteView.jsx, Dashboard.jsx, e2e/fixtures.mjs og src/entropi2/kostplan er ikke ændret.

## Billeder (390 px)
- Før (`foer-saet2-laast-uden-net.png`): passet står på "Sæt 1 af 4" med "Venter på net", låst.
- Efter (`kontrol-offline-tre-saet.png`): "Sæt 4 af 4" med "3 sæt venter på net. De er gemt på telefonen og sendes, når der er net igen." Tallene er læsbare, intet afskåret.
- Efter genindlæsning (`kontrol-genindlaest-svagt-net.png`): samme "Sæt 4 af 4" og mærke, formularen med 80 kg og "Som planlagt" er klar.

## Fund (ikke fejl)
- Kold genindlæsning helt uden net viser stadig "Programmet er ikke tilgængeligt" (Hjem, kendt fra 4106/4152, dokumenteret).
- outputs/_seneste/e2e indeholder gamle 4155-filer (fejl-saet-2, genindlaest-uden-net); de er ikke kopieret.

## Genkontrol ea63d408

PASS.
- Diff cad2a52c..ea63d408 i src: ny lastWaiting() i sessionModel.mjs giver sidste sæt i telefonens kø som "next" kun når ingen åbne sæt er tilbage. Sættet får phase 'queued' (status() tjekker pendingSyncKeys), så Godkend/Spring over ikke kan sende det igen: ingen dublet. done og vurdering tæller stadig kun serverens rækker: ingen falsk bekræftet. Opsummeringen kommer, når sættet er bekræftet, og køen tømmes ved synk: passet er ikke låst. Som ved ordre 3086.
- Prøver (homePendingSets, saetKoe4155, sessionOffline, sessionQuickSet, saetUdenNet3864): 35 af 35 grønne.
- e2e saet-uden-net-4155.spec.mjs: GRØN (tre sæt præcis én gang, ingen dubletter, ingen vandret rulning ved 390 px).
- Billeder set: kontrol-offline-tre-saet.png og kontrol-genindlaest-svagt-net.png ("Sæt 4 af 4", "3 sæt venter på net").
