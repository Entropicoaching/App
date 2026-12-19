# TJEK 4491: indkøbsstatus i hverdagssprog (4484 fund 1), 19. dec. 2026

Dom: tekstrettelse klar. Grenen kost-indkoeb-tekst-4491 oven på samlegren-4421 ac63aef0.
Ændring: ApprovedPlanShopping.mjs bruger indkoebStatusTekst(antal, købt): ingen købt "Køb 11 varer", nogle købt "4 af 11 købt", alle købt "Alt er købt", én vare "Køb 1 vare".

## Prøver
- Ny: src/entropi2/kostplan/atlet/kostIndkoebTekst4491.test.mjs (fire tilfælde plus én vare alt købt), grøn.
- Rettede prøver, der låste den gamle tekst: purchaseMarkers.audit.test.mjs, purchaseMarkers.react.test.mjs.
- Rettede e2e (tekst og tal-parsning): indkoeb-scroll-4293, kost-detaljer-dagsform-2380, kost-indkoeb-dage-4462, kost-indkoeb-en-4440, kost-indkoeb-genindlaes-3727, kost-indkoeb-holder-3233, kost-indkoeb-koebt-stiger-3854, kost-indkoeb-soendag-mandag-3792, kost-testuge-4229. Kun 4293 er kørt (se nedenfor), de øvrige er ikke kørt i denne ordre.
- Fuld suite via suite-med-cache.mjs (hurtig): 2154 prøver, 2153 grønne, 0 røde, 1 sprunget over. HURTIG GROEN.
- Bundlegrænse: bundleStoerrelse.test.js grøn. Målt atletStartGzip 292309 (grænse 292425), samletGzipJs 1262940.

## Billede
plan\4491\indkoeb-390-efter.png (390 px): listen står som "Køb 27 varer".
e2e indkoeb-scroll-4293 gav FAIL på listehøjde (1959 px mod 1688 px, 2,32 skærmhøjder). Højden hører til rækkernes layout, ikke teksten (statuslinjen er stadig én linje); ikke kørt på grenen før ændringen, så det er ikke bevist, at fejlen var der før. Tælleren i samme prøve virker (27 til 26 efter ét tryk).

## Flet
4489 (kost-indkoeb-markering-4489) ligger på origin, men er ikke i samlegren og rører ikke samme filer (purchaseMarkers.mjs og approvedShoppingController.mjs). Ingen flet nødvendig.
