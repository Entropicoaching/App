KONTROL PASS

Ordre 4022, gren atlet-checkin-knapper-4022. Intet er rettet i koden.

1. Knaprækker: energi, stress og smerte er i WeeklyCheckIn.mjs en div med role radiogroup og knapper (type button) med aria-pressed. Hver knap har minHeight 48 (krav mindst 44). Tryk på den valgte værdi kalder update(name, '') og giver dermed tom streng, altså Ikke besvaret. Antal knapper: 5, 5 og 11 (smerte 0 til 10). Rullelisterne (select) er væk.
2. Søvn er uændret et talfelt (input type number, min 0, max 24, step 0.5).
3. Urørt: git status viser kun ændringer i WeeklyCheckIn.mjs og weeklyCheckIn.test.mjs, plus ny fil checkinKnapper4022.test.mjs og plan/4022. weeklyDraft.mjs, weeklySend.mjs, checkinSvar.mjs, CoachWeeklyCheckin.mjs og HomeCheckIn er ikke ændret.
4. Bemærk: den eksisterende weeklyCheckIn.test.mjs er tilpasset (select talt som 2 i stedet for 5, Slet kladde findes på tekst, minHeight 44 for knapperne). Det følger direkte af skiftet fra select til knapper.
5. Prøver: node --test src/entropi2/checkin/*.test.mjs gav 94 tests, 94 pass, 0 fail, 0 cancelled.
