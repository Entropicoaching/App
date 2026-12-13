# Ordre 4156: atletens check-in med smerte og vægt hele vejen, også uden net

Mock, 390 x 844, Chromium. Seed: buildSeed({ withCheckin: true }) i e2e/fixtures.mjs lægger sidste uges check-in
(smerte 4, sted i kommentaren) og en vejning i går. Kun syntetiske data.

## Trin og fund før (kode på kost-coach-samlet-20261213-h, 01482a15)
1. Hjem, Mere i dag, Ugentligt check-in: søvn, energi, stress, smerte 0 til 10, kommentar. Billede foer-390-checkin.png.
2. Smerte: grad kan vælges og fjernes (tryk igen), men intet sted. Fund: smertested findes kun på dagsformens kort.
3. Vægt: intet felt i check-in. Fund: vægt kan ikke gives med check-in; vægtfeltet har ingen prøve her.
4. Send uden net: "Send prøves igen, næste gang du åbner appen". Fund: nettet kommer, men intet sendes, før appen åbnes igen.
5. Kvittering: "Sendt til din coach <dato>", men ikke hvad der blev sendt.

## Rettet
- Smertested "Hvor gør det ondt?" vises ved smerte 1 til 10; tryk på det valgte tal (eller 0) fjerner smerte og sted.
  weekly_checkin_v1 har ingen stedkolonne (ny kolonne kræver migration og Marc), så stedet står først i kommentaren:
  "Smerte: venstre knæ". Coachen ser det i check-in-linjen.
- Kropsvægt (kg): tekstfelt med decimaltastatur; "82,4" og "82.4" er samme tal. Under 30, over 250 eller ikke et tal
  afvises med "Tjek vægten. Den skal være mellem 30 og 250 kg, fx 82,4." eller "Skriv vægten som et tal, fx 82,4.",
  vist når feltet forlades eller ved Send; intet gemmes eller sendes. Vægten skrives i weight_logs (samme tabel som
  Hjems vægtfelt) på vejedagen; dagens række rettes ved gensend, aldrig to rækker samme dag. Sidste uges vægt foreslås ikke.
- Kvittering efter Send: "Din coach har fået: energi 4/5, stress 2/5, smerte 6/10 (venstre knæ), vægt 82,4 kg, kommentar."
- Uden net: teksten siger "prøves igen, når nettet er tilbage, eller næste gang du åbner appen". Hjems check-in-kort
  lytter på online og sender den ventende kladde; den åbne form skifter selv til Sendt med kvittering.

## Prøver
- src/entropi2/checkin/checkinSmerteVaegt4156.test.mjs: 10 enhedsprøver (vægtfelt, smertevalg, kvittering, række, uden net). Rød før, grøn efter.
- e2e/checkin-smerte-vaegt-4156.spec.mjs: hele vejen i mock inkl. setOffline og coachens visning. Rød før (intet stedfelt), grøn efter.
- Tilpasset: weeklyCheckIn.test.mjs (tre felter i formen), weeklySuggestions.test.mjs (kladden har tre nye tomme felter).

## Ikke rettet (andre ordres filer), se TJEK.md
- Hjems påmindelse og vægtkort opdateres ikke efter Send; se TJEK.md (4152).
