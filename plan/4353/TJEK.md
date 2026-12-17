# 4353 TJEK: e2e coach-laest-set-2554

Aarsag: prøven var ikke tidsafhængig, den var forældet. Ordre 3917 og 3934 gjorde coachens tråd til ét ord, "Læst", på alle beskeder og videosvar atleten har læst, og "Set" findes ikke mere (ConversationView.mjs, label-linjen). Prøven fra ordre 2554 krævede stadig præcis én "Læst" og én "Set", så den gav 4 !== 1 hele døgnet. Appen er rigtig, ingen appkode ændret.

Før: rød (4 !== 1) i lys tema, uanset klokken.
Efter: grøn 3 af 3 ved 23:30 (E2E_NU=2026-12-10T23:30:00+01:00) og 3 af 3 ved 00:30 (E2E_NU=2026-12-11T00:30:00+01:00).

Ændring (kun e2e/coach-laest-set-2554.spec.mjs):
- Tiden er låst: testdata bruger E2E_NU (standard 23:30), og browserens Date får samme faste ur via init-script.
- Forventning fulgt efter appen: fire punkter, 4 x "Læst", 0 x "Set", 0 x "Ikke læst endnu".
