# Til Marc: sådan tilbyder du appen til en familie i morgen

Forudsætning: migrationen `supabase/migrations/20261214120000_kost_praeferencer_4191.sql` er kørt (Dhurva kører den efter KONTROL PASS), og grenen familie-start-4191 er flettet og pushet. Før det ser du intet nyt.

## Det, du gør (ca. 15 minutter pr. familie)

1. **Opret begge voksne som klienter** som i dag (Ny atlet: navn, e-mail, kropsvægt, kcal- og proteinmål). Børnene oprettes ikke af dig; de får ingen konto.
2. **Spørg de seks spørgsmål** pr. voksen (samme som kostskillen): hvad kan du lide, hvad kan du ikke lide, allergier og intolerancer, budget til mad pr. uge, tid til madlavning pr. dag, 4 eller 5 måltider. Åbn klienten, Kost & mål, afsnittet "Første uge ud fra kostønskerne", "Udfyld kostønskerne", skriv svarene, Gem. Allergier skal svares ("Ingen allergier eller intolerancer" er et svar), ellers kan der ikke gemmes.
3. **Tryk "Lav første uge (udkast)".** Vælg først startdag: næste mandag (standard) eller i morgen. Regnemodellen er den samme som skillen (opskrifter, 5 %-grænsen, allergier som hårdt filter, budget og tid). Ugen står nu som "Udkast fra Claude" med 7 dage, kcal og protein pr. dag og ✓ inden for målet. Noter under knappen siger, hvis et spørgsmål ikke var svaret (så er der brugt 45 minutter, 5 måltider eller intet budget).
4. **Tryk "Send uge til atleten".** Det er det ene tryk, der godkender. Nu har den voksne Kost-fanen i appen (kostpakken er slået til, fordi der ligger en sendt uge).
5. Gentag 2 til 4 for den anden voksne. Budgettet deles på husstanden, når familien er koblet (voksne tæller 1, børn 0,5); første gang, før koblingen, regnes det for én person.
6. **Sig til familien:** log ind, tryk Kost, rul ned til Fælles, Åbn Fælles. Listen "Sådan kommer I i gang" viser de seks trin: invitér med kode, partneren bruger koden, tilføj børnene under Husstanden (navn, alder, portion, allergier), svar på Dine kostønsker (de kan rette dine svar), vælg fælles aftensmad, lav den fælles indkøbsliste. Hvert trin får ✓, og listen forsvinder, når alt er gjort.
7. **På din forside** står de to voksne samlet med mærket Familie; under ⋯ står "Husstand med ... · 2 børn · budget". Du ser ikke børnenes navne eller allergier (det er husstandens).

## Hvis regnemodellen stopper

Beskeden står i appen, fx "ingen ret passer inden for 30 minutter om dagen" (45 minutter virker med de nuværende opskrifter) eller "Budgettet holder ikke". Ret kostønskerne (mere tid, færre fravalg, større budget) og tryk igen. Ligger der allerede en plan i ugen, siger den det; arkivér eller send den først.

## Det, der ikke er med endnu

- En voksen uden sendt uge har ingen Kost-fane og kan ikke selv svare i appen; derfor spørger du først (trin 2). Et skema under Mere for atleter uden pakke er ikke bygget.
- Fælles ligger nederst under Kost; man skal rulle.
- Ugen i mock for Forælder A: 2.382 til 2.411 kcal mod mål 2.400, 150 til 151 g protein, ingen fisk, ca. 900 kr af de 1.800 kr delt på husstanden. Se plan/4191/VEJEN.md og skærmbillederne i plan/4191/skaerm/efter/.
