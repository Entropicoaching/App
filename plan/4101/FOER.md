# FOER: atletens kostuge i dag (4101)

Målt mod mock med syntetisk atlet og en godkendt uge (mandag til søndag, aftensmad alle 7 dage), uden Ugen-kortet (skjult med CSS kun til billedet).

Hvor atleten ser kosten i dag (src/entropi2/kostplan):
- Kost i bundmenuen åbner "Kost i dag" (atlet/KostIDag.mjs): dagens tal, vægt og dagens planmåltider som knapper ("Aftensmad som planlagt").
- Længere nede, efter knappen "Uge og indkøb", ligger rullemenuen "Vælg plandato" (atlet/KostDayFrame.mjs, linje ca. 94).
- Menuen har kun I dag plus 3 dage frem. Målt valgmuligheder søndag 13. dec.: I dag, I morgen, Om 2 dage, Om 3 dage. Ingen tidligere dage.
- "Kostplan fra din coach" viser dagens plan for den valgte dato. "Din uge" (DinUge.mjs) er kun gennemsnitstal, ikke retter.

Tryk for at se 7 aftensmåltider i dag:
- Det er ikke muligt. Mandag til lørdag (i dag er søndag) ligger før i dag og kan ikke vælges. Kun 4 af 7 dage kan ses, og kun hvis planen dækker dem.
- Mest muligt målt: 1 tryk på "Uge og indkøb" plus 3 valg i menuen (I morgen, Om 2 dage, Om 3 dage) = 4 handlinger (på telefon 2 tryk pr. valg, åbn og vælg, altså op til 7 tryk) for 4 aftensmåltider, hvert vist i en separat visning. Man skal huske retterne, de står aldrig samlet.
- En onsdag giver samme grænse: ons til lør kan ses, man og tir ikke.

Skærmbilleder:
- plan/4101/skaermbilleder/foer-390-kost-uden-ugen.png (Kost i dag, 390 px, uden Ugen)
- plan/4101/skaermbilleder/foer-390-vaelg-plandato.png (efter klik igennem alle 4 dage)

Bevis: kontrolscript C:/Users/nugga/Hara-worker-worktrees/4101-kontrol/kontrol.mjs med FOER=1, rådata i ud.json.
