# 4190 Til Marc: coachens push er bygget færdigt og ligger bag én kontakt, der er slået FRA

1. På forsiden nederst, under den lukkede fold "Indstillinger", står kontakten "Push-notifikationer · Fra". Intet sendes, før du selv trykker den til.
2. Før den kan slås til, skal to ting ske: Dhurva kører migrationen `supabase/migrations/20261214150000_coach_push.sql` (tre nye tabeller, rører intet eksisterende), og du udruller funktionen u8-push med `C:\Users\nugga\Hara\COACH-PUSH-UDRUL.cmd` (kræver dit Supabase-login i browseren; ingen nøgler i filen). Indtil da siger kortet "Push er ikke klar endnu", og kontakten kan ikke trykkes.
3. Trykker du kontakten til, spørger telefonen om lov, og denne enhed tilmeldes. Andre enheder (pc, anden telefon) tilmeldes med "Tilmeld denne enhed" på samme kort. Kontakten gælder for alle enheder på én gang.
4. Du får ét samlet push pr. kørsel (hvert 5. minut), aldrig ét pr. hændelse: fx "Entropi · 3 nye: 1 ny besked, 1 video venter på feedback og 1 check-in med smerte 7/10". Ingen atletnavne i pushet; tryk åbner forsiden.
5. Hændelser: ny besked fra en atlet, ny video fra en atlet, check-in med smerte 6/10 eller mere (grænsen kan sættes 5 til 8). Hver kan slås fra på kortet.
6. Stille timer: standard 22.00 til 07.00. Det nye samles og kommer bagefter. Ens tider betyder push hele døgnet.
7. Intet pushes to gange: funktionen husker hver besked, video og check-in, den har sendt om. Beskeder du allerede har læst, videoer med feedback og check-ins du har sat som set tæller ikke med.
8. Fjern og Læst i appen fjerner også tallet: notifikationen lukkes, og tallet på appens ikon følger antallet af åbne opgaver (0 rydder det).
9. Gamle ting giver ikke push den dag, du slår til: kun det, der kommer efter tilmeldingen (og højst 24 timer tilbage).
10. Atletens push (pakke D) er stadig udkast og uændret. Cron-jobbet, der kalder u8-push hvert 5. minut med headeren x-u8-cron, og hemmelighederne VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT og U8_CRON_SECRET skal sættes i Supabase af dig (scripts/u8-vapid-noegler.mjs laver dem, skriver intet).
