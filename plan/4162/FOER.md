# 4162 FØR: opvarmning ligger som almindelige øvelser

## Hvordan opvarmning ligger i dag
- Tabellen `exercises` har kun `session_id, name, sets, reps, intensity, note, recommended_weight, exercise_order`. Der er intet felt, ingen sektion og ingen markering for opvarmning (grep i supabase/ og src/ gav intet).
- Skillen entropi sender `sessions[].exercises[] = {name, sets:[{reps, weight}], rpeTarget, note}` til `create_program_week`. Opvarmning kommer derfor ind som almindelige øvelser, kun kendelige på navnet.
- Coachen skriver også opvarmning som almindelige øvelser i Program (src/dashboard/ProgramTab.jsx).
- Det, appen kalder opvarmning i dag, er noget andet: en beregnet stige før første arbejdssæt (src/warmup.js, session/opvarmning/OpvarmningView.mjs), coachens skabeloner pr. løft (`warmup_templates`) og mobilitet før passet. Ingen af dem markerer en programøvelse.
- Passet (src/entropi2/session) viser én øvelse og ét sæt ad gangen. Det åbner på første øvelse i rækkefølgen, altså første opvarmningsøvelse.

## Måling ved 390 px (mock, syntetiske data)
Pas: fem opvarmningsøvelser (1+2+2+2+1 sæt) før Squat 4 sæt. Script: `e2e/opvarmning-blok-4162.skaerm.mjs foer`.
- Passet åbner på "Opvarmning: Cat-cow", sæt 1 af 1, med vægtfelt og Godkendt.
- Hurtigste vej til første sæt i Squat: "Spring øvelsen over" og "Ja, spring resten af øvelsen over" fem gange.
- **11 tryk og 10 rul** fra "Start dagens pas" til Squat sæt 1 af 4 (knapperne ligger under skærmens kant hver gang).
- Spring over skriver sprungne sæt i sæt-loggen; logger atleten i stedet opvarmningen, skal der skrives en vægt i hvert sæt (8 sæt).
- Skærmbilleder: `4162-foer-pas-aabner.png`, `4162-foer-squat-naaet.png`.
