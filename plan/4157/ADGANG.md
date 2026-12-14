# 4157 Adgang: ny atlet fra invitation til første skærm

Gren adgang-ny-atlet-4157 fra kost-coach-samlet-20261213-i (f6f924ad). Mock, 390 x 844, Chromium.
Prøve: `E2E_VITE_PORT=5287 E2E_MOCK_PORT=8987 VITE_SUPABASE_URL=http://127.0.0.1:8987 UDMAPPE=plan/4157/efter node e2e/adgang-ny-atlet-4157.spec.mjs`

## Vejen trin for trin
1. Coachen logger ind, Ny atlet, navn og mail, Opret nu, Kopiér invitation. Teksten har linket `/?opret=1&mail=...`. Appen sender intet selv. Billede efter/4157-1.
2. Atleten åbner linket: Opret konto med mailen udfyldt og hjælpeteksten om samme mail. Billede 4157-2.
3. Atleten taster en forkert mail og opretter: "Næsten klar." med "Skriv til din coach" og "Log ud og skift mail". Ingen datafejl. Billede 4157-3.
4. Log ud, åbn linket igen, opret med den rigtige mail: claim kobler rækken, og atleten lander på velkomsten ("Velkommen, ..." med Videre). Billede 4157-4.
5. Samme link bruges igen: "Der findes allerede en konto med ...", skift til Log ind med mailen udfyldt, login virker. Billede 4157-5.
6. Udløbet eller brugt link fra mail (`#error=access_denied&error_code=otp_expired`): dansk besked på Log ind, fejlen fjernes fra adressen. Billede 4157-6.
7. Glemt kode: kvittering "Tjek din mail" med mailen, råd om spam, "Tilbage til log ind" og "Send linket igen". Billede 4157-7.
8. Udløbet nulstillingslink: besked og "Tilbage til log ind" i stedet for "Bekræfter linket..." for evigt. Billede 4157-8.
9. Coachen åbner atletens invitationslink og logger ind som sig selv: coachens forside, ikke atletens. Billede 4157-9.

## Fund før rettelsen (samlegren i)
- A. Udløbet eller brugt link fra mail gav loginsiden uden et ord; fejlen blev stående i adressen.
- B. Udløbet nulstillingslink: "Bekræfter linket..." for evigt, ingen vej tilbage.
- C. Invitationslinket brugt igen: i mocken "Der findes allerede en konto ... Log ind i stedet", men formularen blev stående på Opret. I produktion svarer Supabase uden fejl (bruger uden identiteter), så appen sagde "Tjek din email, vi har sendt et bekræftelseslink" til en der allerede har konto. Blindgyde.
- D. Invitationen blev stående i adressen efter oprettelse, så Log ud førte tilbage til Opret konto. E2e var rød her før rettelsen (plan/4157/e2e-foer.log).
- E. Glemt kode: kun en grøn linje over en uændret formular; let at trykke igen og igen.
- F. Rolleopslaget efter login havde intet ur: appens eneste sikkerhedsnet (12 s) er brugt op, før atleten er færdig med at skrive koden. Hang opslaget, stod skelettet for evigt; kastede det, også. Enhedsprøven var rød før.

## Rettet
- src/adgangLink.mjs (ny): linkFejl, adresseUdenLinkFejl, adresseUdenInvitation. Prøver i src/adgangLink.test.mjs.
- src/Auth.jsx: besked ved linkfejl (læst ved modulstart, før auth-js rydder hash), konto findes: skift til Log ind med besked, invitationen fjernes fra adressen efter login eller oprettelse, kvitteringsvisning efter Glemt kode.
- src/SetNewPassword.jsx: linkfejl vises straks, ellers efter 10 s uden session; knap Tilbage til log ind.
- src/App.jsx, kun rolleopslagsblokken i onAuthStateChange: eget ur på 15 s pr. opslag efter login og catch på opslaget; begge giver "Kunne ikke indlæse" med Prøv igen. Prøver i src/rolleopslagNyAtlet4157.test.mjs (hænger, kaster, ny atlet, coach).
- e2e/adgang-ny-atlet-4157.spec.mjs og e2e/adgang-ny-atlet-4157.fixtures.mjs (ny fixturefil, e2e/fixtures.mjs er ikke rørt).

## Ikke rettet, bemærket
- "Prøv igen" på fejlskærmen kalder opslaget uden eget ur (render udenfor blokken). Hænger det igen, står skelettet; genindlæsning hjælper.
- scripts/verify-athlete-password-reset.mjs og verify-athlete-self-service.mjs var røde før (gamle kildemønstre); ikke i suiten, ikke rørt.
- Mocken har ingen /verify, så bekræftelsesmailens klik prøves ved at gå direkte til fejladressen. Rigtig mail i produktion er ikke prøvet.
- Ingen RPC, RLS eller migration ændret.

## Suite og bundlegrænse
- Suite før (samlegren i): 2889 prøver, 0 røde. Suite efter 87399d00: én rød, bundleStoerrelse (samletGzipJs 1086007 mod grænsen 1085700).
- Målt: samlegren i 1085098, grenen 1086007 (+909 bytes for linkbeskeder, kvittering og ur). Tallet hævet 1034000 -> 1035000 (målt/1,05 rundet op) i 05896f84 med begrundelse i prøvefilen og commit-beskeden.
- Suite efter 05896f84: 2880 prøver, 0 røde (plan/4157/suite-efter2.log). Optællingen 2889 før mod 2880 efter skyldes cachetællingen i suite-med-cache (samme 2880 i den røde kørsel); ingen prøve er fjernet.
