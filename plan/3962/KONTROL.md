KONTROL PASS
Diff: KostTab.jsx faar 7 nye linjer (tre imports og ét kort med KostFaneUge under maalene); maalene er urorte oeverst.
Dashboard.jsx, AthleteView.jsx og kostplan/atlet er ikke i git status, altsaa urorte.
KostFaneUge.mjs genbruger readClaudeWeek, statusText, seenText, missedText (kun tekstlinjer, ingen send- eller ret-knapper) og UgeOpskrifter (Kostlog mod planen).
Uden plan vises kun 'Ingen kostuge sendt endnu'; uden klient vises intet.
Kun laesning: ingen insert, update, upsert, delete eller rpc; meal_logs hentes for netop atleten, 7 dage, max 500 raekker.
kostplan_v1_seen tolereres: testen og e2e lader tabellen give fejl, og uge og Set haandteres uden nedbrud.
Ingen noegler fundet i de nye filer; testdata er syntetiske ('Testklient 3962').
Proever: coachKostfaneSamlet3962 + kostMaalKobling 17 af 17 groenne; claudeWeekSet + coachKostlog3957 9 af 9 groenne.
Skaermbillederne (1280 og 390) viser e2-vejen, som allerede samler maal, plan og kostlog; de beviser derfor ikke KostTab.jsx direkte.
KostTab-vejen er dog daekket af testen 'KostTab beholder maalene oeverst og monterer kostfanen derunder'.
efter.log viser 0 fejl i src-proeverne.
Bemaerkning: den aeldre vej har ikke eget skaermbillede; ikke et krav for PASS.
