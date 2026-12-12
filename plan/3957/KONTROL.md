KONTROL PASS

Uafhængig kontrol af diff mod origin/kost-coach-testuge-3945.

1. Ingen nye forespørgsler og ingen skrivning: KostlogModPlan.mjs er ren model og visning uden databasekald. PortalPlan.mjs sender kun den allerede læste nutritionRead.mealLogs videre, og kun når læsningen er klar, komplet og hører til atleten. Der er ingen insert, update, upsert eller rpc.
2. Matchlogik: måltider matches efter navn med navnNoegle, som atletens aabneLoggedeIds. Fri rækker (erFriRaekke) og dagskvitteringer (isDayReceipt) udelades, og hver logrække dækker højst ét planmåltid. Afvigelse på over 10 procent kcal giver Andet. Ikke planmåltider vises som Andet logget.
3. Ingen atletnavne, rigtige data eller nøgler. Testrækker og render.mjs bruger opdigtede måltider.

Tests: kommandoen ls src/entropi2/kostplan/coach/*.test.mjs | xargs node --test --test-concurrency=2 gav tests 398, pass 398, fail 0.
