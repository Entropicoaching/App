# KONTROL 4229 (separat, kun mocken, 390 x 844)

Kørt:
- A. e2e/kost-testuge-4229.spec.mjs på porte 5439/8439: RESULTAT: PASS, ingen FEJL-linjer, browserfejl [], scrollWidth 390.
- C. Eget script C:/tmp/4229k/k.mjs (onsdag 2026-12-16 kl. 07:00Z): vægt 82.4, Morgenmad spist, Ret mængde, fokus, abc, 154, Alt som planlagt, Ugen.

Billeder (set med Read):
- dag1-kost-390.png: 751 af 990 kcal og 53 af 72 g læsbart, "Vægt gemt: 82,4 kg." med komma, knapperne "Spist: Morgenmad 154 g" osv. uden overlap eller afskæring.
- dag7-kost-390.png: samme; "Snit 7 dage: 82,1 kg" ombrydes til to linjer, men er læsbar. Ingen vandret rulning.
- onsdag-indkoeb-390.png: Ugen med dagvælger og tre måltidskort, tal læsbare, intet overlap.
- kontrol-ugen-390.png: Ugen viser "Spist 751 / 990 kcal 53 / 72 g protein" med bjælker. Intet overlap.

Punkter:
1. OK. Egen kørsel: efter 154 g 239 kcal, efter Alt som planlagt 751 / 990 i Kost i dag og 751 i Ugen ([data-dag-sum]).
2. OK. Efter tryk på Ret mængde har "Ny mængde Morgenmad" fokus, selectionStart=0, selectionEnd=3 (værdi 308); 154 erstatter, Enter gemmer (239 kcal).
   Ugyldigt "abc" + Enter: intet gemmes, 478 kcal uændret, meal_logs uændret. Feltet står åbent med "abc" (ingen lukning).
3. OK. Tastet 82.4 giver "Vægt gemt: 82,4 kg."; ingen punktum-tal på Kost (spec'en tjekker alle 7 dage).
4. OK. Spec'en går mandag til søndag og giver PASS.

Bemærkning (ikke fund): måltidskortene i Ugen viser planens 478 kcal for Morgenmad, også når 154 g er spist; kun "Spist"-summen følger de rettede gram. Det står ikke i 4229s påstand.

DOM: PASS
