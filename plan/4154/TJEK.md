# 4154: filer uden for de rene film- og uploadfiler

- src/entropi2/home/homeSessionBridge.mjs ligger under home/, men er passets film-bro (ordre 3079: Film sættet lukker og genåbner passet). Rettelsen rører kun film-indpakningen: sættet skrives til videosiden, og `filmSendt` gives til passet. Hjem, næste måltid og daglige handlinger (4152) er ikke rørt. Flettes 4152 samme aften, er sammenstød kun muligt i `sessionProps` (3 linjer).
- src/entropi2/session/sessionView.mjs: kun Film sættet-blokken (ordre 1610v/2033f), 3 linjer.
- AthleteView.jsx, Dashboard, coachens videomodal, indbakke og tråd er ikke rørt.
