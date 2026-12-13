# Kontrol af ordre 3977

Dom: PASS

Begrundelse:
- Forsidens check-in-blok (data-coach-checkin-idag) henter nu teksten fra checkinFor(id).tekst, altså samme checkinVigtigt-kald som Indbakken (linje 311). Før brugte den den løse checkinTekst(signal).
- Navnet står nu kun i knappen (fed, efter et mellemrum og punktum, derefter teksten). Det separate navnelinje-element er fjernet, så navnet vises synligt én gang. Navnet står også i aria-label, som er skjult for øjet.
- Rørte filer: kun src/entropi2/coach/CoachScreen.mjs, den nye prøve checkinTekst3977.test.mjs og to billeder i plan/3977. Ingen anden kode.
- Prøvefilerne checkinTekst3977, checkinSignal2969, checkinVigtigt3055 og coachIDag: 27 prøver, 27 grønne, 0 røde.
- Fuld suite er kørt af ordren: før 0 røde, efter 0 røde.
