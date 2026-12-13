# 4151 PUSH-KLAR: er coach-delen færdig nok til coachens push-notifikationer? (13. dec. 2026)

## Svar: nej, ikke endnu. Tæt på.

Marc 12. dec. om coach-push: "vent til den er blevet udbedret og færdig arbejdet, tænker det er mere i det".

## Hvad der nu er på plads (gren coach-faerdig-4151)
- Notifikationer kan fjernes enkeltvis og alle på én gang, med Fortryd (3914, 3994, 4104, prøvet i 4109 og her).
- Besked, video og check-in kan besvares fra forsiden, tråden og modalen; Gem og næste går videre til næste atlet, også når videoen åbnes fra tråden (4151).
- Læst-status er én formulering ("Læst", "Ikke læst endnu") i liste, tråd og kostuge (3976).
- Skabeloner er ens overalt med forklaring ved tom liste (3979, 4000).
- Check-in-teksten er ens på forsiden og i Coach Briefing (3977).
- Siden sidst uden nul-tal, med 1000-loft og lokal dato (3980, 3997).
- Følg op og Siden sidst kan deles mellem enheder, når tabellen coach_foelg_op_v1 findes (4107, migration ikke kørt).
- Videomodalen har svar og Send øverst, analysen bag én knap (3991).

## Hvad der mangler, før push kan slås til
1. **Push-grundlaget findes ikke i produktion.** Coachen har kun tællere; atletens push-tabeller ligger som udkast (supabase/sql/udkast/20261111120000_u8_push_D_DRAFT.sql), edge-funktionen u8-push er ikke udrullet og giver 404 ved hvert atletbesøg (K fund 15, ordre 4025). Coach-push kræver migration (push-abonnementer pr. coach), udvidelse af u8-push og Marcs ja. Ingen af delene er bygget i 4151 (grænse: ingen migration mod produktion, ingen push slået til).
2. **Marcs egen afprøvning efter aftenens push.** Det, der er rettet i dag (Gem og næste-køen, videosvar fra tråden), er kun set i mock. Marc bør bruge coach-forsiden og trådene en morgen i den rigtige app, før push lægges oven på.
3. **4107s migration skal køres** (Dhurva efter KONTROL PASS, Marc 13. dec.), ellers viser mobil og pc stadig hver sit Følg op. Ikke en spærring for push, men en del af "færdig arbejdet".
4. **Små rester uden spærring:** forsidens atletkort har to ordlyde for kostdage; "Også"-linjen og Coach Briefing tæller det samme på to måder (4 i badgen, 2 ulæste i tråden er rettet af 3993, men badgen tæller stadig videoer med).

## Anbefaling
Slå coach-push til i to trin: først migration og u8-push for coachen (kræver Marcs ja og en ny ordre), derefter én morgen hvor Marc kører forsiden og trådene i den rigtige app med 4151 inde. Er den morgen uden fund, er coach-delen færdig nok.
