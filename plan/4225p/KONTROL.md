# KONTROL ordre 4225p (separat K, 15. dec. 2026)

Resultat: PASS

Ingen kode ændret. Mock-supabase og Vite på egne porte (5725/8725, 5726/8726), Playwright headless ved 390 x 844, ingen nøgler (mocken fik en syntetisk offentlig nøgle via E2E_U8_PUBLIC_KEY).

1) Coachens forside: Indstillinger er lukket som standard og ligger under Mere. Kontakten 'Push-notifikationer · Fra' viser 'Slå til, og du får ét samlet push...', ikke 'ikke klar'. Mock leverer nøglen fra u8-push (public-key). Ingen vandret rulning. Billede: k-fra-390.png.
   Bemærkning: 4190-scriptets sidste trin (tryk på kontakten) forventer gammel tekst 'u8-push er ikke udrullet endnu', som hører til mock uden nøgle. Med nøgle giver tryk i headless 'Det lykkedes ikke' (ingen rigtig push-tjeneste). Det er forventet og ikke en fejl i 4225p.
2) Atlet Kost, Ugen og måltid med opskrift (syntetisk atlet, kost-ugen-overblik-4205): RESULTAT PASS, scrollWidth 390, ingen browserfejl. Måltidet viser ingredienser, opskrift med trin og fødevaredata. Billeder: 1-ugen-390.png, 2-maaltid-390.png, gennemgang.txt.
