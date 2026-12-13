KONTROL PASS

1. gemOgNaeste.mjs: efterSvar(athleteId, kind='message') er bagudkompatibel. gemOgNaesteKlar kræver stadig kind 'message', så tråden viser ikke knappen for videorækker, og efterSvar(a) rører ikke en videorække. efterVideoSvar bruger kind 'video'. Beskedvejen er uændret (testet).
2. VideoReviewModal.jsx: sendToAthlete tager indbakkens egen vej (saveVideoAndNext) uden at kalde efterVideoSvar, så der er ingen dobbeltkørsel. Ellers kaldes efterVideoSvar kun når saveApproveShare/sendVideoReply returnerer sand (begge returnerer true ved bekræftet svar og false ved fejl, lås eller forkert atlet). Dynamisk import fanger fejl, så svaret står. Detaljer-fold ligger inde i coachRyd-grenen, og ikke-coachRyd-grenen er urørt. Fjernelsen af hjælpeteksten "Sendes med knappen" er harmløs.
3. node --test på de seks filer: 31 prøver, 31 bestået, 0 fejlet.

Ingen kildefiler rørt, ingen git-skrivning, ingen fetch.
