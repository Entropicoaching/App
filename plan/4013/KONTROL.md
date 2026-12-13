KONTROL PASS

Ordre 4013, commit abb5aa73 på gren coach-ugebrev-checkin-4013. Kontrolleret uafhængigt med git diff HEAD~1 HEAD. Intet under src er rørt af kontrollen.

Krav
1. readWeeklyLetter.mjs læser weekly_checkin_v1 (seneste række med week_start fra 12 til 0 dage før i dag, filtreret på atlet) og tracking_daily_v1 for ugen. Fejl eller manglende tabel giver ingen check-in og ingen kast, så brevet er som før. Mangler tabellen tracking_daily_v1, bruges check-in alene. OK.
2. weeklyLetterContext.mjs får et kort afsnit med søvn, energi, stress, smerte, atletens kommentar (højst 200 tegn, blanktegn samlet) og dagstal. Teksten gengiver kun atletens tal og ord uden vurdering. Ugyldige tal (uden for skala) giver fejl. OK.
3. ugebrevCheckin4013.test.mjs dækker kun-check-in uden readiness_logs, manglende tabeller, anden atlet og ugyldigt tal. OK.
4. Ingen ændring i ConversationView.mjs, readLetterNutrition.mjs, src/dashboard eller src/entropi2/kostplan. OK. Kun fem filer i ugebrev-mappen er ændret.

Prøver
node --test src/entropi2/coach/ugebrev/*.test.mjs: 44 prøver, 44 grønne, 0 røde. Hele suiten er ikke kørt (kørt tidligere: 2120, 0 røde).

Egne stikprøver (opdigtede data)
- Kommentar med anførselstegn, {{x}}, $& og linjeskift kommer ordret og uden fejl ind i teksten (ingen replace-fortolkning).
- Check-in fra ugen før (30. nov. når i dag er 10. dec.) bruges, hvis den nyeste uge mangler. Teksten viser tydeligt "uge fra" datoen, så det er ikke vildledende.
- Anden atlets række afvises. Dagsrækker for anden atlet filtreres fra.

Mindre fund, ikke grund til FAIL
- Kommentaren afkortes med slice(0,200) på UTF-16-enheder. En emoji på grænsen kan blive delt, og der opstår et løst surrogat (set i stikprøve med 150 emojis). Det kan i værste fald give problemer ved gem som JSON/Postgres. Rettelse senere: afkort med Array.from(comment).slice(0,200).join('').
- energi og stress accepteres som decimaltal (3,5) selvom skalaen er hele tal. Harmløst.
- Et ugyldigt check-in (fx energi 9) får hele brevet til at give state error i stedet for at udelade check-in. Det er bevidst i prøven, men strengere end for manglende tabeller.
- Der ligger en utracket fil e2e/ugebrev-checkin-4013.spec.mjs i worktree, ikke i commit. Hører ikke til diffen.
