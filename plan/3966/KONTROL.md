KONTROL PASS

Aendringen er korrekt og minimal: kun ApprovedPlanShopping.mjs (dagknapper bygges af shoppingWindow(s?.base ?? today)) og approvedShoppingController.mjs (base lagt i state), plus den nye prøve indkoebDagknapper3966.test.mjs. Ingen andre filer rørt (git status: to ændrede, én ny prøve, plan/3966).

Kørt med node --test: indkoebDagknapper3966 3/3, approvedShopping.react 19/19, approvedShoppingUge2373 3/3, indkoebPlanuge3953 3/3, approvedShopping 19/19. Ingen fejl.

Prøven bruger faste datoer (start = 2026-11-07 fra fixturen, øvrige dage regnet derfra med en fast hjælpefunktion, ingen Date.now eller dagens dato). Dækker søndag aften før planugen, to dage før, og midt i planugen (uændret). Kun syntetiske data.
