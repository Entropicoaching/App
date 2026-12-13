# Kontrol af ordre 3972 (kostugelinje)

Dom: PASS

Tal: node --test src/entropi2/kostMaal/*.test.* src/entropi2/coach/*.test.*: 709 prøver, 709 bestået, 0 fejlet.

Logik i nutritionWeek.mjs (diff mod HEAD~1):
- Én sætning pr. mål, fx "Energi mod profilens mål: ramt 0 af 6 dage." Mål med 0 dage i nævneren filtreres fra, så "0 af 0" kan ikke opstå.
- Uden plan og uden loggede dage eller uden profilmål returneres null. KostMaal.mjs linje 93 tjekker goalWeek før goalWeek.text, så der er ingen krasj.
- Med plan returneres null, hvis den samlede tekst er tom, aldrig et objekt med tom tekst.
- Planblokken og øvrige dage-blokken skjules uden loggede dage. Fri-pulje-sætningerne (Basemåltider fulgt, Fri pulje holdt) er bevaret.
- Uvurderede dage uden profilmål får stadig sin forklaring.

Fund: ingen fejl. Bemærkning: fri-pulje-sætningen vises også, hvis kun den findes, hvilket er bevidst.
