# KONTROL ordre 3955

Diff: git diff 4ad9b0a7..HEAD -- src e2e (6 filer: KostIDag.mjs, kostIDagModel.mjs, to eksisterende prøver, ny kostIDag3955.test.mjs, ny e2e-spec).

(a) PASS. KostIDag.mjs importerer MealRecipe og viser den ved meal.opskriftId. MealRecipe.mjs er ikke rørt i diffen.
(b) PASS. De to ret-knapper (linje 495 planmåltid, 573 logget række) hedder nu Annuller. Fortryd ved fjernet måltid, gruppe og valg er uændret.
(c) PASS. statusLinje bruger hele tal via hele(). "(mål ...)" afgøres med forskel over 0,01 på uafrundede tal. Ny prøve dækker 159,6 mod 160,3.
(d) PASS. approvedShopping*.mjs, kostvaneModel.mjs, AthleteView.jsx, Dashboard.jsx og MealRecipe.mjs er ikke i diffen.

Prøver: node --test på de angivne filer, 87 tests, 87 grønne, 0 fejl.

Forventningsændring 176,4 g til 176 g i kostAfrunding3228 og kostSumAfrunding3818: rimelig. Den er en direkte følge af kravet om hele tal i hovedlinjen, kun formatet i teksten ændres, ikke selve tallene eller logikken. De to prøver tester stadig samme adfærd (nået, mangler, på telefonen).

KONTROL PASS
