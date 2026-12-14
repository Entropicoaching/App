KONTROL 4162: PASS

Egen måling ved 390 px (e2e/opvarmning-blok-4162.skaerm.mjs, mock, syntetiske data):
- Før (4162-foer): 11 tryk og 10 rul fra "Start dagens pas" til Squat sæt 1 af 4. Passet åbner på "Opvarmning: Cat-cow".
- Efter: 1 tryk og 0 rul. Passet åbner på Squat, Sæt 1 af 4. Ingen sidelæns rulning, 0 opvarmningssæt i sæt-loggen.
- Efter-scriptet bekræfter blokken øverst, titel "Opvarmning (5 øvelser, ca. 8 min)", fem øvelser og "klaret" efter samlet afkrydsning.
- Kopien af scriptet i 4162-foer er slettet igen. Ingen af mine processer kører.

Skærmbilleder (set med egne øjne):
- foer-pas-aabner: "Opvarmning: Cat-cow", sæt 1 af 1, vægtfelt og Godkendt. Opvarmning er en almindelig øvelse.
- foer-squat-naaet: Squat med lang liste "Sprunget over" for opvarmningssæt. Spring over skriver altså sæt i loggen.
- efter-pas-aabner: sammenfoldet "Opvarmning (5 øvelser, ca. 8 min)" øverst, derunder Squat sæt 1 af 4, 80 kg, RPE 8.
- efter-blok-aaben: blokken udfoldet med fem øvelser med afkrydsningsfelter, "Kryds hele opvarmningen af" og note om at den ikke tæller som sæt.
- efter-blok-klaret: alle fem afkrydset, titel "Opvarmning klaret", knap "Fjern afkrydsning". Passet står stadig på Squat.

Prøver: 3 filer, 12 tests, 12 bestået, 0 fejl.

Kodefund:
- Gamle programmer uden markering: splitSession rører ikke et pas uden opvarmningsøvelser, og returnerer samme objekt (cache). Et pas hvor alle øvelser er opvarmning vises som før. Prøve dækker "pas uden markering ser ud som i dag".
- Fejlagtig opvarmning: kun navn der starter med Opvarmning/Opv./Warm-up efterfulgt af mellemrum, kolon, punktum eller bindestreg, eller is_warmup === true. Almindelige øvelser som "Warm..." uden skilletegn rammes ikke. Bemærk: gamle programmer, hvor coachen selv har skrevet "Opvarmning: ..." foran navnet, bliver nu en blok (det er hensigten og en forbedring).
- exercise_logs: opvarmningBlok og opvarmningBlokDom skriver kun til localStorage (entropi_opvarmning_4162:<pas>). Ingen supabase-kald, ingen indsættelser.
- Volumen: volumeModel filtrerer sæt i opvarmningsøvelser fra. Opvarmningsøvelser fjernes fra session.exercises, så de indgår ikke i sæt, top set eller fremgang i passet.
- Coach: ét tryk-knap i ProgramTab bruger den eksisterende updateExercise (kun navnet ændres, aria-pressed), prøvet.
- AthleteView.jsx og Dashboard.jsx er ikke rørt (ikke i diff). ProgramTab.jsx er ikke låst.
- Færdigstatus: opvarmning er ikke en del af exercises i passet, så et pas er færdigt, når alle arbejdssæt er logget, uanset afkrydsning. Der er ingen eksplicit prøve for netop dette, men det følger af opbygningen.
- Små bemærkninger, ikke fejl: afkrydsningen ligger kun på telefonen (ikke på tværs af enheder); historiske logs af opvarmningsøvelser uden for atletens Volumen-fane er ikke filtreret.
