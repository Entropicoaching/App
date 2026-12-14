# Ordre 4199: check-in hele vejen på Hjem

Gren checkin-hjem-4199 fra kost-coach-samlet-20261214-q (525f5153) plus atlet-checkin-hele-vejen-4156 (f813c470, var ikke i q).

## Hvad atleten og coachen ser (mock, 390 px, syntetisk atlet)
- Hjem før: den rolige linje "Ugens check-in mangler" og kortet "Seneste vægte" (83,1 kg 13. dec.).
- Atleten sender check-in med smerte 6 (venstre knæ) og vægt 82,4 under Mere i dag.
- Hjem efter, uden genindlæsning: linjen er væk, "Klaret: vægt", og "Seneste vægte" viser 82,4 kg i dag · 83,1 kg 13. dec.
- Coachen: mærket "Smerte 6/10 · venstre knæ" over ugens tal (orange; fra 7/10 rødt).

## Hvordan
- checkinSendtSignal.mjs: sendOgHusk melder et varigt signal, når ugen er nået frem (med vejedag og vægt). Ingen toast.
- HomeSession lytter, tegner igen og lægger check-in'ets vejning i weightLogs, til værten selv har en nyere liste.
- SenesteVaegte.mjs: lille kort under "I dag" med højst tre vejninger, én pr. dag.
- CoachWeeklyCheckin: smerteMaerke(row).

## Prøver
- src/entropi2/checkin/checkinHjem4199.test.mjs: 4 prøver, røde før (modulerne fandtes ikke), grønne efter.
- e2e/checkin-hjem-4199.spec.mjs: rød før (intet kort Seneste vægte), grøn efter.
- e2e/checkin-aabner-selv-2974.spec.mjs var rød efter 4156 (energi og smerte er knapper nu); låserne rettet, grøn.
- e2e/checkin-smerte-vaegt-4156.spec.mjs grøn; logger nu mangler:0 efter send.
- Bundle: 1106855 før (allerede over grænsen efter 4156), 1107803 efter; samletGzipJs 1052800 -> 1055100.

## Fund, ikke rettet her
- Kortet under Mere i dag lukker efter Send; kvitteringen står da kun som overskrift "Sendt til din coach". Sådan var det før.
- Smertested i egen kolonne kræver migration (Marc), står stadig først i kommentaren.
