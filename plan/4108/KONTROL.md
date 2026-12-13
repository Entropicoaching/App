# KONTROL ordre 4108 (commit c1886a47)
Tjekket: migration, tests, diff, e2e i mock med og uden tabel, skærmbillede 390 px.
1. RLS: kun authenticated har rettigheder (revoke fra public og anon). Select: atlet (user_id) og atletens coach (coach_id). Skriv (insert, update, delete): kun atleten selv; coach kan ikke skrive. Anden atlet og fremmed coach ser intet; anon ser intet. Update kun på kolonnerne goal, weight_class, competition_date, target_weight, updated_at. Check-regler på længde og vægt. Migrationen er ikke kørt.
2. Prøver: 92 pass, 0 fail (rls, atletMaal4108, profile/*, oversigt*).
3. Diff: lokale mål fjernes først efter vellykket skrivning op (syncProfileGoals). Findes rækken, vinder databasen, den lokale post røres ikke. Uden tabel (42P01, PGRST205) eller ved læsefejl returneres null, og localStorage bruges som før; teksten er uændret uden klient/tabel. Ved skrivefejl i tabellen gemmes intet lokalt og fejl vises, intet tabes. AthleteView og Dashboard.jsx er ikke rørt (kun OversigtTab.jsx, én import og én linje).
4. e2e mock: med tabel vises "Atletens mål: Vægttab · stævne 14.03.2027" (læseligt ved 390 px, billede plan/4108/kontrol-coach-maal-390.png); med E2E_HIDE_TABLES=athlete_goals_v1 ingen linje (LINJER: []).
Fund: ingen fejl. Bemærkning: en atlet der kun har lokale mål og får en fejl ved opflytning, ser stadig lokale mål (korrekt reserve).
KONTROL: PASS
