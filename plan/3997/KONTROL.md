# Kontrol 3997: PASS

- `node --test src/entropi2/coach/sidenSidst*.test.mjs` (BelowNormal): 9 prøver, 9 grønne, 0 fejl.
- Diffen er lille og afgrænset: sidenSidst.mjs sorterer nyeste først (order desc på tidskolonnen) og kun hvis builderen har order, så ældre mocks i 3921 og 3980 virker stadig.
- Loftet på 1000 fjerner nu de ældste rækker, og teksten AFKORTET_TEKST siger 'Viser de seneste 1000 pr. type: tallene kan være højere.' Ingen andre steder i src bruger den gamle tekst.
- Den nye prøve dækker lokal dato (00:30 dansk tid) og at de nyeste 1000 hentes ved loftet. Kun syntetiske data, ingen nøgler eller fetch.
