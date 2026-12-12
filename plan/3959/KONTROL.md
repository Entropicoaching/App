KONTROL PASS

Ordre 3959, gren kost-faerre-gentagelser-3959, ucommittet oven på 4a839620.

Krav 1: harOpskrift slår opskrift_id op i samme opskriftsliste som MealRecipe. Kost i dag viser kcal og protein i stedet for varelinjen, når opskriften er kendt, og Se opskrift står ved måltidet. Dagens kostplan skjuler gramlisten for kendte opskrifter. Uden eller med ukendt opskrift_id vises gram som før (dækket af prøve).
Krav 2: WaterDayLog ligger nederst i det åbne lag i en lukket details med summary "Vand og væskemål". Din uge, kostvane og indkøb står før. Ingen tekster er fjernet. Details har key, summary er et ægte tastaturbetjent element.
Krav 3: Ingen forbudte filer er rørt. Ændret er kun KostIDag.mjs, KostplanAtlet.mjs, kostVandUnderDinUge3102.test.mjs, plus nye maaltidOpskrift.mjs, prøven og e2e-spec (syntakstjek ok).
Prøver: de ønskede filer kørt fra src/entropi2, 85 af 85 grønne.

Bemærkning, ikke fejl: variablen ugeAt i KostLag (KostIDag.mjs linje 653) bruges ikke længere og kan fjernes. Ingen nøgle- eller tilgængelighedsfejl fundet. e2e-specen er ikke kørt af kontrollen.
