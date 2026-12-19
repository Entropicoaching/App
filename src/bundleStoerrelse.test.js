// ORDRE 2566r: forebyggelse mod en app, der stille og roligt bliver langsommere.
// Bygger appen og fejler, hvis den samlede gzip-JS vokser mere end 5 % over tallet fra 29. nov. 2026
// (efter 2566r, 2566r2 og 2566r3 samlet i 2595), eller hvis skærmenes egne chunks (Dashboard, AthleteView) gør det.
// Vokser appen med vilje, hæves tallene her i samme commit og begrundes i commit-beskeden.
import test from 'node:test'
import process from 'node:process'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const ROOT = join(import.meta.dirname, '..')
// ORDRE 2600: coachens Oversigt, Log og Kost & mål er egne chunks; Dashboard 208727 -> 155646, samlet +0,7 % (fanerne
// ligger nu i egne filer, der kun hentes ved brug eller forhentes).
// ORDRE 3008: main var over grænsen uden 2991 (1002251 mod 1001746) efter 2969, 2982 og 2985; samlet hævet 954044 -> 960000 (+0,6 %).
// ORDRE 3100: de samlede PASS-grene (3050 til 3094) vokser samlet til 1008669; tallet hæves 960000 -> 963810 som i 3011p (+0,4 %).
// ORDRE 3210: PASS-grenene 3183, 3185, 3202, 3206 og 3208 (datatab, kostregning, lokal maaltidskoe, opdateringsvagt,
// historik over midnat) vokser samlet til 1014817 (+5,3 % over 963810); tallet haeves 963810 -> 967000 (+0,3 %).
// ORDRE 3216: 3211 til 3214 oven på samlet-3210 vokser samlet til 1015782 (+0,1 % over 1014817); tallet haeves 967000 -> 968000.
// ORDRE 3223: faerdig for i dag i maaltidskoeen og fast id for planmaaltidet vokser samlet til 1016544 (+762 over 1015782); tallet haeves 968000 -> 969000.
// ORDRE 3233: indkøbsmarkeringer pr. uge i stedet for pr. dag (purchaseMarkers) vokser samlet med ca. 0,1 %; tallet haeves 968000 -> 969000.
// ORDRE 3234: den fælles vægtgrænse (30 til 250 kg, ét ekstra tryk over 3 kg) i Kost, Hjem og hurtiglog vokser samlet til 1016666 (+0,03 % over grænsen); tallet haeves 968000 -> 969000.
// ORDRE 3237: 3233, 3234 og 3235 samlet oven på samlet-3232 maaltes til 1018327 (+1783 over 1016544, +0,18 %); tallet haeves 969000 -> 970000.
// ORDRE 3201p: samlet-3201 gav 1008549 mod grænsen 1008000; samlet hævet 960000 -> 965000 (+0,5 %).
// ORDRE 3190: enkel visning lægger 3637 bytes til (EnkelUge og ProgramEnkel er lazy chunks, Mig-valget og pausefoden ligger
// i eksisterende chunks); samlet hævet 965000 -> 968500 (+0,4 %).
// ORDRE 3271p: 3259 til 3270, enkel visning, vand, vægt (Dhurva 8. dec.); samlet 1012721 -> 1024647 (+11926), tallet hævet 970000 -> 976000.
// ORDRE 3279: smerte og søvn i Enkel visning (Hjems egen DayFeeling genbrugt), samlet 1024846, +46 byte over; tallet hævet 976000 -> 977000.
// ORDRE 3288: Enkel visning viser noter, I dag og bekræftelse; samlet 1024647 -> 1025204 (+557), tallet hævet 976000 -> 977000.
// ORDRE 3289: kostlinjen i enkel visning (EnkelKost, lazy chunk, +1168 bytes samlet 1025815); tallet hævet 976000 -> 977000.
// ORDRE 3291p: 3284, 3288 og 3289 samlet maalt 1026569; tallet haevet 977000 -> 978000 (maalt/1,05 rundet op).
// ORDRE 3303: ferie og Hent igen i ProgramEnkel; samlet maalt 1026947; tallet haevet 978000 -> 979000 (maalt/1,05 rundet op).
// ORDRE 3326: Pas lavet-reglen i weekSessions (adresseretSomPasLavet) lægger ca. 180 bytes til; samlet maalt 1028131; tallet haevet 979000 -> 980000.
// ORDRE 3327: vurdering 1 til 5 efter Pas lavet i enkel visning (enkelVurdering.mjs i de lazy enkel-chunks); samlet maalt 1029044.
// ORDRE 3330p: 3326, 3327 og 3328 samlet maalt 1029388; tallet haevet 979000 -> 981000 (maalt/1,05 rundet op).
// ORDRE 3331: seneste besked og videosvar som tekst i Enkel visning (senesteBesked.mjs i lazy chunk, senesteVideoSvar); samlet maalt 1028327 (+1380); tallet haevet 979000 -> 980000.
// ORDRE 3336: rekordkortet i Enkel visning (EnkelRekord og fælles homeRecordHook); samlet maalt 1028000; tallet haevet 979000 -> 980000 (maalt/1,05 rundet op).
// ORDRE 3332: Ny kostuge er paa vej i Enkel visning (EnkelKost + dagen/programtypen i HomeSession); samlet maalt 1027996 (+46 over); tallet haevet 979000 -> 980000.
// ORDRE 3345p: seks enkel-grene samlet maalt 1030754; tallet haevet 981000 -> 982000 (maalt/1,05 rundet op).
// ORDRE 3351p: 3347, 3349 og 3350 samlet maalt 1031856; tallet haevet 982000 -> 983000 (maalt/1,05 rundet op).
// ORDRE 3361: kosten i Entropi 2 laeser egne foedevarer og databaseskabeloner; main 1030752, grenen 1031312 (+560); tallet haevet 982000 -> 983000.
// ORDRE 3362p: coach 3357+3358+3359 og kost 3361 samlet maalt 1033084; tallet haevet 983000 -> 984000 (maalt/1,05 rundet op).
// ORDRE 3369p: 3363+3364+3367 samlet maalt 1033290; tallet haevet 984000 -> 985000 (maalt/1,05 rundet op).
// ORDRE 3386p: 3370a+3370b+3371+3372+3373+3374+3377+3378+3385 samlet maalt 1034745; tallet haevet 985000 -> 986000 (maalt/1,05 rundet op).
// ORDRE 3629p: samlet-flet maalt 1041725; tallet haevet 986000 -> 993000 (maalt/1,05 rundet op).
// ORDRE 3789p: samlet-3789p (flettede PASS-grene efter 3629p) maaltes til 1043743; tallet haeves 993000 -> 995000 (+0,2 %), dashboard 155800 -> 157000 (maalt 163658).
// ORDRE 3824p: samlet-3824p efter main 3fc600e3 maaltes til 1046338; tallet haeves 995000 -> 997000 (maalt/1,05 rundet op).
// ORDRE 3846p: samlet-3846p (3825 til 3827 og 3780 oven paa 3824p) maaltes til 1048915; tallet haeves 997000 -> 1000000 (maalt/1,05 rundet op).
// ORDRE 3892p: samlet-3892p (3885 og 3887, 3857 til 3868 oven paa 3852p) maaltes til 1050977; tallet haeves 1000000 -> 1001000 (maalt/1,05 rundet op).
// ORDRE 3874: RPE og RIR i ord i den enkle uges planlinje (ca. 0,6 kB kode); samlet gzip maaltes til 1044801, tallet haeves 995000 -> 996000 (+0,1 %).
// ORDRE 3854: tre kostdomme (startdato-afvisning, Købt nulstilles, plan mod mål) maaltes til 1044820; tallet haeves 995000 -> 995500 (+0,05 %).
// ORDRE 3855: rekordgenberegning og Hent igen-status; samlet maalt 1045611; tallet haeves 995000 -> 996000 (maalt/1,05 rundet op).
// ORDRE 3893p: samlet-3893p (3854 til 3856, 3870 til 3882 oven paa 3892p) maaltes til 1052440; tallet haeves 1001000 -> 1003000 (maalt/1,05 rundet op).
// ORDRE 3914: Fjern og Fjern alle paa coachens notifikationer (coachFjern.mjs i CoachScreen) maaltes til 1053596 (+1156); tallet haeves 1003000 -> 1004000 (maalt/1,05 rundet op). dashboardGzip maalt 165081, CoachScreen ligger i dashboard-chunken; tallet haeves 157000 -> 158000.
// ORDRE 3918: Gem og næste, ventetidskø og videofilter tændt (coachSaveNext, videoQueueWait, videoQueueFilter og fjernet-filter i Dashboard) maaltes til 1054966 (+1370); tallet haeves 1004000 -> 1005000 (maalt/1,05 rundet op).
// ORDRE 3919: Set af atleten paa check-in-svar og kostuge (laestStatus.mjs i CoachScreen) maaltes til 1054913 (+1317); sammen med 3918 samlet i 3927 ca. 1056283, tallet haeves 1005000 -> 1006000 (maalt/1,05 rundet op).
// ORDRE 3920: favoritsvar i beskedsvaret og check-in-svaret (CoachQuickReplies.mjs) maaltes til 1056008 (+ca. 1000); tallet haeves 1005000 -> 1006000 (maalt/1,05 rundet op).
// ORDRE 3921: Nyt siden sidst pr. atlet (sidenSidst.mjs i CoachScreen) maaltes til 1055682 (+769 over 3919); tallet haeves 1005000 -> 1006000 (maalt/1,05 rundet op).
// ORDRE 3923: en tråd pr. atlet i coachens Beskeder (coachEnTraad.mjs og sporsmaerker) maaltes til 1056373 (+365); tallet haeves 1006000 -> 1007000 (maalt/1,05 rundet op).
// ORDRE 3927: samlet-gren coach-samlet-20261212 (3914, 3917 til 3923, 3926 oven paa ffb4880e) maaltes til 1058896; tallet haeves 1007000 -> 1009000 (maalt/1,05 rundet op); dashboardGzip maalt 166524, 158000 -> 159000.
// ORDRE 3929: coachens opfoelgning paa Entropi 2-forsiden (foelgOp.mjs, kontrol under ⋯); dashboardGzip maalt 166088; tallet haeves 158000 -> 158500 (maalt/1,05 rundet op).
// ORDRE 3930: 3928 og 3929 flettet ind i samlegrenen; samlet maalt 1059480; tallet haeves 1009000 -> 1010000 (maalt/1,05 rundet op); dashboardGzip 159000 er nok (3929 maalt 166088).
// ORDRE 3931: sikker haandtering af manglende athletes.notes (coachNotes.mjs, CoachNotesPage.mjs); dashboardGzip maalt 167001; tallet haeves 159000 -> 159500 (maalt/1,05 rundet op).
// ORDRE 3935: Siden sidst tæller beskeder og forklarer sig, Også-linjen samles; dashboardGzip maalt 167503; tallet haeves 159500 -> 160000 (maalt/1,05 rundet op).
// ORDRE 3938: runde 2 (3933 til 3937) flettet i samlegrenen; samlet maalt 1061287; tallet haeves 1010000 -> 1011000 (maalt/1,05 rundet op); dashboardGzip 160000 er nok.
// ORDRE 3941: opskrifterne (trin og ingredienser, ca. 8 kB gzip) kommer med i atletens kostvisning; maalt 1060583, tallet haeves 1003000 -> 1011000 (maalt/1,05 rundet op).
// ORDRE 3942p: samlet-3942p (coach-samlet, 3939, 3940, 3941) maaltes til 1071574; tallet haeves 1011000 -> 1021000 (maalt/1,05 rundet op).
// ORDRE 3963: samlegren kost-coach-samlet-20261213 (16 grene) maaltes til 1076969; tallet haeves 1021000 -> 1026000 (maalt/1,05 rundet op).
// ORDRE 3982: samlegren b (3963 plus 8 grene) maaltes til 1077325; tallet haeves 1026000 -> 1030000, dashboardGzip 160000 -> 160100 (maalt 168009).
// ORDRE 4094: samlegren g-coach (f plus 4001 og coachgrene 4011 til 4023) maaltes til 1081793; tallet haeves 1030000 -> 1032000 (graense 1083600).
// ORDRE 3987: samlegren c (b plus 3979, 3980, 3983, 3985) maaltes dashboardGzip 168194; tallet haeves 160100 -> 160200 (sum af de fire grenes smaa tilvaekster).
// ORDRE 3991: videomodalen faar Gem og naeste og folden Vis analyse; dashboardGzip 168333 maaltes, tallet haeves 160200 -> 160400.
// ORDRE 4091: Noter-knap paa coachens forside (NoterKnap4091.mjs); dashboardGzip maalt 168536; tallet haeves 160400 -> 160600 (maalt/1,05 rundet op).
// ORDRE 4011: coachens Hjem-kort taeller pas efter atletens regel (laesning i HubTab, regnestykket lazy i pasKlaret4011.mjs); dashboardGzip maalt 168744; tallet haeves 160600 -> 160800 (maalt/1,05 rundet op).
// ORDRE 4102: samlegren h (g-atlet, g-coach og 4024, 4026, 4027, 4096, 4097) maaltes samlet 1082273 og dashboardGzip 168887; dashboardGzip haeves 160800 -> 161000 (graense 169050), samlet 1032000 er nok.
// ORDRE 4105: samlegren i (h plus 4095, 4101, 4103, 4104) maaltes samlet 1085098; samletGzipJs haeves 1032000 -> 1034000 (maalt/1,05 rundet op), dashboardGzip 161700 er nok.
// ORDRE 4104: Fortryd efter Fjern i coachens notifikationer (fortrydFjern4104.mjs og linjen i CoachScreen) maaltes til dashboardGzip 169688; tallet haeves 160800 -> 161700 (graense 169785).
// ORDRE 4163: Frida-naeringsdata (139 foedevarer, ca. 11 KB gzip) og kostens tabeller maaltes samlet 1099634; samletGzipJs haeves 1034000 -> 1048000 (maalt/1,05 rundet op).
// ORDRE 4162: opvarmning som blok i passet (opvarmningBlok.mjs, opvarmningBlokDom.mjs) og knappen i coachens Program maaltes samlet 1086447; samletGzipJs haeves 1034000 -> 1035000 (maalt/1,05 rundet op).
// ORDRE 4157: linkfejl, konto findes, kvittering efter Glemt kode og ur paa rolleopslaget (Auth, SetNewPassword, adgangLink.mjs) maaltes samlet 1086007 (+909 over samlegren i); tallet haeves 1034000 -> 1035000 (maalt/1,05 rundet op).
// ORDRE 4158: forklaring uden kostpakke under Mere og Egne tal paa stedet i Kost i dag; maalt foer 1085098, efter 1085764 (+666); samletGzipJs haeves 1034000 -> 1035000 (maalt/1,05 rundet op), dashboardGzip uaendret.
// ORDRE 4164: samlegren k (i plus 4154, 4157, 4158) maaltes samlet 1087081; samletGzipJs haeves 1035000 -> 1036000 (maalt/1,05 rundet op), dashboardGzip uaendret.
// ORDRE 4101: Ugen (kost-ugeoverblik, ca. 1,9 kB gzip) i atletens og coachens Kost; maalt 1073484 paa egen gren, tallet haeves 1021000 -> 1023000 (maalt/1,05 rundet op).
// ORDRE 4152: 4101 flettet i samlegren h maaltes til 1084174 (over graensen 1083600); med Hjems kosttal og Ugen-signalet maaltes 1085010.
// Tallet haeves 1032000 -> 1034000 (maalt/1,05 rundet op, graense 1085700).
// ORDRE 4107: Foelg op og Siden sidst i coach_foelg_op_v1 (laesning, skrivning og engangsflytning i foelgOp.mjs og sidenSidst.mjs); dashboardGzip maalt 169943 (+1056 over h 168887); tallet haeves 161000 -> 161900 (maalt/1,05 rundet op, graense 169995).
// ORDRE 4151: samlegren i plus 4104 og 4107 plus 4151 (Gem og naeste fra traaden, koe fra forsiden, videoraekker skelnes) maaltes samlet 1086410 og dashboardGzip 170945;
// samletGzipJs haeves 1034000 -> 1035000 og dashboardGzip 161900 -> 162900 (maalt/1,05 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4167: samlegren l (k plus 4155, 4152, 4151) maaltes samlet 1089582; samletGzipJs haeves 1036000 -> 1090000, dashboardGzip 162900 er nok.
// ORDRE 4172: samlegren m (l plus 4166, 4162, 4163) maaltes samlet 1104903 og dashboardGzip 170919; samletGzipJs saenkes 1090000 -> 1053000 (l-tallet var for hoejt) (maalt/1,05 rundet op, graense 1105650), dashboardGzip 162900 er nok.
// ORDRE 4168: opvarmning som blok i atletens Program-fane (ProgramTab.jsx og to linjer i opvarmningBlok.mjs) maaltes samlet 1086785; samletGzipJs haeves 1035000 -> 1035100 (maalt/1,05 rundet op).
// ORDRE 4174: samlegren n (m plus 4168, 4171, 4169) maaltes samlet 1105216 og dashboardGzip 170912; samletGzipJs 1053000 -> 1052600 (maalt/1,05 rundet op, graense 1105230).
// ORDRE 4175: samlegren o (n plus 4173, kostRetGram) maaltes samlet 1105260 (+44 over n); samletGzipJs 1052600 -> 1052700 (maalt/1,05 rundet op, graense 1105335).
// ORDRE 4176: n plus 4173 (1105260) og Kost i dag laesbar (statusBidder, faner kun for planens maaltider) maaltes samlet 1105425; samletGzipJs 1052600 -> 1052800 (maalt/1,05 rundet op, graense 1105440), dashboardGzip uaendret.
// ORDRE 4179: opvarmning som blok i Programs enkle visning (ProgramEnkel.mjs, EnkelUge.mjs) maaltes samlet 1105539 (+279 over o); samletGzipJs 1052700 -> 1052900 (maalt/1,05 rundet op, graense 1105545).
// ORDRE 4202: samlegren q plus 4179 flettet; samletGzipJs 1052800 -> 1053100 (q 1105425 plus 4179s 279, /1,05 rundet op). Maales igen efter 4202s egne aendringer nedenfor.
// ORDRE 4202: enkel visning som kort pr. oevelse (felter, RPE-maerke, saetbokse, foldet opvarmning) maaltes samlet 1107852 (+2148 over q plus 4179); samletGzipJs 1053100 -> 1055100 (maalt/1,05 rundet op, graense 1107855).
// ORDRE 4099: Kost, Fælles (husstand) med fælles indkøbsliste trækker husstandens plan.mjs og indkoeb.mjs (pakninger) med ind; maalt 1077213, tallet haeves 1021000 -> 1026000 (maalt/1,05 rundet op).
// ORDRE 4150: familie i Kost, Fælles (børneprofiler, fælles aftensmad med portion(), allergener og priser, kryds og budget) trækker
// husstandens opskrifter og realisme med ind i kostchunken; maalt 1084932, tallet haeves 1026000 -> 1034000 (maalt/1,05 rundet op).
// ORDRE 4165: fælles aftensmad erstatter eget aftensmåltid på den personlige og den fælles liste (læsning af husstandens måltider
// i indkøbet, note på listen) og priserne samlet i husstand/priser.mjs; maalt 1085830 (+898 byte), tallet haeves 1034000 -> 1035000 (maalt/1,05 rundet op).
// ORDRE 4182: samlegren r (q plus 4179 plus familiekost 4099, 4150, 4165, 4170) maaltes samlet 1120141 (husstandens kode i kostchunken); samletGzipJs 1052900 -> 1066900 (maalt/1,05 rundet op, graense 1120245).
// ORDRE 4195: svar paa video under klippet, Filmet-linje og nye svar i samtalen (ConversationView, conversationModel) maaltes samlet 1105964 (+539 over 4176); samletGzipJs 1052800 -> 1053300 (maalt/1,05 rundet op, graense 1105965), dashboardGzip uaendret.
// ORDRE 4204: samlegren s (r plus 4202, 4195, 4201) maaltes samlet 1122712; samletGzipJs 1066900 -> 1069300 (maalt/1,05 rundet op, graense 1122765).
// ORDRE 4208: samlegren t (s plus 4199, 4197, 4198, 4194) maaltes samlet 1127378; samletGzipJs 1069300 -> 1073700 (maalt/1,05 rundet op, graense 1127385).
// ORDRE 4213: samlegren u (t plus 4206 med 4205, 4211 med 4200) maaltes samlet 1131905; samletGzipJs 1073700 -> 1078005 (maalt/1,05 rundet op, graense 1131905).
// ORDRE 4209: forslag til naeste saet i passet (naesteSaetForslag.mjs) maaltes samlet 1123287; samletGzipJs 1069300 -> 1069800 (maalt/1,05 rundet op, graense 1123290).
// ORDRE 4214: samlegren v (u plus 4209) maaltes samlet 1132461; samletGzipJs 1078005 -> 1078535 (maalt/1,05 rundet op, graense 1132462).
// ORDRE 4217: portionsregler (portioner.mjs, portionSpaend.mjs) i coachens Generér, fri-puljen og husstandsplanen og antal portioner i opskriften maaltes samlet 1133158 (+697 fra v); samletGzipJs 1078535 -> 1079200 (maalt/1,05 rundet op, graense 1133160). Samlegren x (w plus 4217) maaltes samlet 1153450; samletGzipJs 1098040 -> 1098600 (maalt/1,05 rundet op, graense 1153530), dashboardGzip uaendret.
// ORDRE 4156: check-in med smertested, kropsvaegt, kvittering og send ved online maaltes samlet 1083634 (+1361 fra h); samletGzipJs haeves 1032000 -> 1033000 (graense 1084650).
// ORDRE 4199: samlegren q plus 4156 maaltes 1106855; check-in-signal, Seneste vaegte og smertemaerket hos coachen giver 1107803 (+948); samletGzipJs haeves 1052800 -> 1055100 (maalt/1,05 rundet op).
// ORDRE 4197: Generer naeste uge viser dage, oevelser, saet og kg og danske fejltekster (naesteUgeUdkast.js og udkastpanelet i ProgramTab.jsx); q maaltes samlet 1105425, med 4197 1106172 (+747); samletGzipJs 1052800 -> 1053500 (maalt/1,05 rundet op, graense 1106175), dashboardGzip uaendret.
// ORDRE 4198: q plus Ret denne dag ved dagen (retDag.mjs, dagens editor i ClaudeWeek) maaltes samlet 1106630; samletGzipJs 1052800 -> 1054000 (maalt/1,05 rundet op, graense 1106700), dashboardGzip uaendret.
// ORDRE 4198 (KONTROL fund): den udfyldte editor bag Flere rettelser gendannet i PortalPlan; maaltes samlet 1107061; samletGzipJs 1054000 -> 1054400 (maalt/1,05 rundet op, graense 1107120).
// ORDRE 4205: kostens uge som dagknapper, maaltidskort og maaltidet i dybden (UgeDage.mjs) maaltes samlet 1122323 (+2182 fra r); samletGzipJs 1066900 -> 1068900 (maalt/1,05 rundet op, graense 1122345).
// ORDRE 4206: rigtige opskrifter paa coachens 24 maaltider (tid, portioner, trin), opslag via foedevarer og 21 nye Frida-raekker; samlet maalt 1124795 (+2472); samletGzipJs 1068900 -> 1071300 (maalt/1,05 rundet op).
// ORDRE 4200: uden net viser fanerne en dansk besked og spoerger serveren foer genindlaesning (LazyBoundary, lazyChunkLoad; +237 i delt-start); maalt foer 1105427, efter 1105744; samletGzipJs 1052800 -> 1053100 (maalt/1,05 rundet op, graense 1105755), dashboardGzip uaendret.
// ORDRE 4211: Hjem uden net paa under 3 s (App.jsx viser rollegaettet ogsaa ved INITIAL_SESSION, +15 i index); maalt foer 1105744, efter 1105759; samletGzipJs 1053100 -> 1053200 (maalt/1,05 rundet op, graense 1105860), dashboardGzip uaendret.
// ORDRE 4191: samlegren q (1105425) plus husstanden 4099 til 4170 flettet ind (ca. 9 kB: Kost, Fælles, familie, priser) plus
// kostønsker (KostPraeferencer, praefKlient), Første uge i coachens Kost & mål (FoersteUge, foersteUgeModel) og regnemodellen
// opskriftUge som egen chunk via import() (hentes først ved tryk); maalt samlet 1134016; samletGzipJs haeves 1052800 -> 1081000 (maalt/1,05 rundet op).
// ORDRE 4191: coachens forside laeser husstandene (useHusstande, husstandTekst) og viser maerket Familie; dashboardGzip maalt 171261;
// tallet haeves 162900 -> 163200 (maalt/1,05 rundet op).
// ORDRE 4190: coachens push bag en kontakt (CoachPushKort, coachPushData, coachPushRegler i CoachScreen, badge i sw.js) maaltes samlet 1110950 (+5525 over q 1105425, kortet er en lazy chunk, der hentes naar folden aabnes); samletGzipJs 1052800 -> 1058100 (maalt/1,05 rundet op, graense 1111005); dashboardGzip maalt 171376 (+457 over q 170919, uden lazy chunk var det 175007), 162900 -> 163300 (graense 171465).
// ORDRE 4218: samlegren w (v 1132461 plus 4191 familie-start og 4190 coach-push) maaltes samlet 1152941; samletGzipJs 1078535 -> 1098040 (maalt/1,05 rundet op, graense 1152942).  dashboardGzip maalt 171632; 163300 -> 163460 (maalt/1,05 rundet op).
// ORDRE 4223: Generér ved hoeje maal (hoejeMaal.mjs), coachens graenser i portionsspaendet og Ret gram-advarslen (portioner.mjs i ClaudeWeek og view); maalt foer 1153450, efter 1154579 (+1129); samletGzipJs 1098600 -> 1099600 (maalt/1,05 rundet op, graense 1154580), dashboardGzip uaendret.
// ORDRE 4224: Generér ved lave maal (laveMaal.mjs) og mellemmaaltidernes loft (hoejeMaal.mjs, index.mjs); maalt foer 1154579, efter 1155450 (+871); samletGzipJs 1099600 -> 1100500 (maalt/1,05 rundet op, graense 1155525), dashboardGzip uaendret.
// ORDRE 4228: Fremgang i hovedloeft i passet og linjen top set mod sidst (topSetFremgang, fremgangDom, fremgangRead i passets chunk); maalt samlet 1155398; samletGzipJs 1098600 -> 1100400 (maalt/1,05 rundet op), dashboardGzip uaendret.
// ORDRE 4235p: samlegren aa (z, 4228, 4229) maaltes samlet 1157509; samletGzipJs 1100500 -> 1102400 (maalt/1,05 rundet op til naermeste 100, graense 1157520), dashboardGzip uaendret.
// ORDRE 4230: forsidens samlede overblik over det, der venter (venterOverblik4230.mjs i CoachScreen, dashboard-chunken); maalt samlet 1154638 (+ca. 1100), dashboardGzip 172798; samletGzipJs 1098600 -> 1099700 og dashboardGzip 163460 -> 164600 (maalt/1,05 rundet op).
// ORDRE 4237p: samlegren ab (4230, 4227, 4233) tager den hoejeste graense pr. tal fra aa og 4230.
// ORDRE 4227: faelles maaltidsregler (maaltidsRegler.mjs) i Generér, hovedmaaltidets femtedel og mildere trin (generator/index.mjs, hoejeMaal.mjs); maalt efter 1157416; samletGzipJs 1100500 -> 1102400 (maalt/1,05 rundet op, graense 1157520); dashboardGzip maalt 171679, 163460 -> 163600 (graense 171780).
// ORDRE 4233: Kost samlet (indkoeb som knap Indkoeb (N varer) i ApprovedPlanShopping, kostoensker foldet, laget omdoebt) maaltes samlet 1155774; samletGzipJs 1100600 -> 1100800 (maalt/1,05 rundet op til naermeste 100, graense 1155840), dashboardGzip uaendret.
// ORDRE 4237p: samlegren ab (4230, 4227, 4233 oven paa aa) maaltes samlet 1160996; samletGzipJs 1102400 -> 1105800 (maalt/1,05 rundet op til naermeste 100, graense 1161090), dashboardGzip maalt 172882, 164600 -> 164700 (maalt/1,05 rundet op).
// ORDRE 4229: kostens testuge (Ugen taeller rettede gram, ret gram med fokus og Enter, vaegt med komma i KostIDag, UgeDage, UgeOverblik, KostDayFrame) maaltes samlet 1153549 (+99 fra x 1153450); samletGzipJs 1098600 -> 1098700 (maalt/1,05 rundet op til naermeste 100, graense 1153635), dashboardGzip uaendret.
// ORDRE 4234: flettet med 4228 (fremgang) og Alle saet klaret (alleSaetKlaret.mjs i passets chunk, ProgramTab) samt godkend fast nederst; maalt samlet 1159651; samletGzipJs 1100500 -> 1104500 (maalt/1,05 rundet op), dashboardGzip uaendret.
// ORDRE 4231: krydset i enkel visning foelger loggen (glem i lavPasLavet, EnkelUge); maalt foer 1159651, efter 1159830 (+179); samletGzipJs 1104500 -> 1104600 (maalt/1,05 rundet op, graense 1159830), dashboardGzip uaendret.
// FLETNING 4232: main aa (1102400) plus 4233 (+200) giver 1102600.
// ORDRE 4232: Faelles oeverst for en familie (FaellesOeverst og iHusstand i Entropi2Kost), foerste uge hel eller intet og coachens raad kun i udkastet (foersteUgeModel, ClaudeWeek); maalt samlet 1158055; samletGzipJs 1102600 -> 1103000 (maalt/1,05 rundet op til naermeste 100, graense 1158150), dashboardGzip uaendret.
// FLETNING 4240p: samlegren ac (ab, 4234, 4231, 4232, 4239) maaltes samlet 1163656; samletGzipJs 1105800 -> 1108300 (maalt/1,05 rundet op til naermeste 100, graense 1163715), dashboardGzip uaendret.
// ORDRE 4242 (flettet oven paa samlegren ac): menuens og ikonets tal fra indbakken (indbakkeTal.mjs i MobilNav, Sidebar og CoachScreen) og lukning af svar-notifikationer i ConversationEntry maaltes samlet 1164213; samletGzipJs 1108300 -> 1108900 (maalt/1,05 = 1108800 rundet op, plus 100 for hashvariation, graense 1164345); dashboardGzip maalt 173145 foer fletning (MobilNav og Sidebar laeser tallet), 164700 -> 165000 (maalt/1,05 = 164900, rundet op med 100 for hashvariation).
// ORDRE 4269: Pas lavet fast nederst og Alle saet pr. oevelse i enkel visning (EnkelUge); maalt samlet 1163965 (+145 over graensen 1163820); samletGzipJs 1108400 -> 1108600 (maalt/1,05 rundet op til naermeste 100, graense 1164030), dashboardGzip uaendret.
// ORDRE 4286: ugenote foldet til en linje, kg-felt paa top set og Tilbage til Hjem i enkel visning (EnkelUge, ProgramEnkel); maalt samlet 1164744 (+714 over graensen 1164030); samletGzipJs 1108600 -> 1109300 (maalt/1,05 rundet op til naermeste 100, graense 1164765), dashboardGzip uaendret.
// ORDRE 4300: top set fremgang over uger i enkel visning (enkelTopFremgang, EnkelUge genbruger 4228s topSetFremgang, som nu deles mellem passet og enkel visning); maalt samlet 1166338 (+1573 over graensen 1164765); samletGzipJs 1109300 -> 1110800 (maalt/1,05 rundet op til naermeste 100, graense 1166340), dashboardGzip uaendret.
// ORDRE 4300 kontrol: afkrydsede saet taeller som loeftet i enkel visning (enkelTopFremgang); maalt samlet 1166374 (+34 over graensen 1166340); samletGzipJs 1110800 -> 1110900 (graense 1166445), dashboardGzip uaendret.
// ORDRE 4245: Generer parrer maelk, skyr og havregryn (parGraenser, maelkForhold, maksGramIMaaltid i maaltidsRegler.mjs), roterer protein i ekstra mellemmaaltider og fjerner et ekstra maaltid under 100 kcal; maalt 1164758 foer de to sidste rettelser; samletGzipJs 1108300 -> 1109700 (plads til rettelserne efter KONTROL), dashboardGzip uaendret.
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1109700, dashboardGzip 165000, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4243: raadsfilteret, fangst af kastet netfejl og Faelles foerst naar svaret er kendt maaltes samlet 1158158; samletGzipJs 1103000 -> 1103100 (maalt/1,05 rundet op).
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1109700, dashboardGzip 165000, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4250 (oven paa 4247): appens ikontal fra ét sted (u8/ikontal.mjs i supabase.js, indbakkeTal, coachPushData, lukSvarNotifikationer og HomeSession); maalt samlet 1164657; samletGzipJs 1108900 -> 1109300 (maalt/1,05 = 1109197 rundet op til 1109200, plus 100 for hashvariation, graense 1164765), dashboardGzip uaendret.
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1109700, dashboardGzip 165000, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4252 (oven paa 4250): atletens note til coachen sendes som besked (pasNoteTilCoach.mjs i HomeSession) og Indbakkens raekke viser beskeden (CoachScreen); maalt samlet 1165123 (+466 over 4250); samletGzipJs 1109300 -> 1109800 (maalt/1,05 = 1109641 rundet op til 1109700, plus 100 for hashvariation, graense 1165290), dashboardGzip uaendret.
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1109800, dashboardGzip 165000, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4253 (oven paa 4252): programfanens vurdering med kommentar sendes som note til coachen (pasNoteTilCoach i saetSkrivning, ogsaa fra koeen, og i ProgramEnkel); maalt samlet 1165339 (+216 over 4252); samletGzipJs 1109800 -> 1110000 (maalt/1,05 = 1109847 rundet op til 1109900, plus 100 for hashvariation, graense 1165500), dashboardGzip uaendret.
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1110000, dashboardGzip 165000, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4254 (oven paa 4252): coachen svarer direkte i Indbakkens raekke (indbakkeSvar4254.mjs i CoachScreen, genbruger samtalens insert og Analyse-fanens createSendReplyHandler, som allerede ligger i startbundlen; lazy import proevet og gav 393 byte mere); maalt samlet 1166474 (+1351 over 4252); samletGzipJs 1109800 -> 1111100 (maalt/1,05 = 1110928 rundet op til 1111000, plus 100 for hashvariation, graense 1166655); svarfeltet ligger i Dashboard-chunken med CoachScreen, maalt dashboardGzip 174588; dashboardGzip 165000 -> 166400 (maalt/1,05 = 166275 rundet op til 166300, plus 100 for hashvariation).
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1111100, dashboardGzip 166400, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4261: vareloftet (vareLofter, holdUnderLoft, loftTekst i portioner.mjs med maaltidsRegler.mjs) i coachens Ret gram, editor og skabelon; maalt 1165767; samletGzipJs 1109700 -> 1111000, dashboardGzip uaendret.
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1111100, dashboardGzip 166400, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4262 (oven paa 4260): log ud rydder ikonets tal og de viste notifikationer (logUdRyd.mjs i supabase.js, ca. 0,5 kB) og coachens notifikationer lukkes kun ved faldende tal; maalt samlet 1166664 (+9 over graensen, ca. 190 byte over 4260); samletGzipJs 1111100 -> 1111200 (maalt/1,05 = 1111108 rundet op, plus lidt luft).
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1111200, dashboardGzip 166400, athleteViewGzip 99446); endelig maaling sidst.
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1111200, dashboardGzip 166400, athleteViewGzip 99446); endelig maaling sidst.
// FLETNING 4232: main aa (1102400) plus 4233 (+200) giver 1102600.
// ORDRE 4232: Faelles oeverst for en familie (FaellesOeverst og iHusstand i Entropi2Kost), foerste uge hel eller intet og coachens raad kun i udkastet (foersteUgeModel, ClaudeWeek); maalt samlet 1158055; samletGzipJs 1102600 -> 1103000 (maalt/1,05 rundet op til naermeste 100, graense 1158150), dashboardGzip uaendret.
// ORDRE 4243: raadsfilteret, fangst af kastet netfejl og Faelles foerst naar svaret er kendt maaltes samlet 1158158; samletGzipJs 1103000 -> 1103100 (maalt/1,05 rundet op).
// FLETNING 4266: kost-indkoeb-naeste-4264 (1105800) plus 4243; graensen fra 4264 beholdes og maales i suiten.
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1111200, dashboardGzip 166400, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4269: Pas lavet fast nederst og Alle saet pr. oevelse i enkel visning (EnkelUge); maalt samlet 1163965 (+145 over graensen 1163820); samletGzipJs 1108400 -> 1108600 (maalt/1,05 rundet op til naermeste 100, graense 1164030), dashboardGzip uaendret.
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1111200, dashboardGzip 166400, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4270: atletens vurdering og note med dato under passet i coachens Programfane (pasNoteLinje i ProgramTab.jsx); maalt samlet 1166869 (+109 over graensen, ca. 200 byte); samletGzipJs 1111200 -> 1111400 (maalt/1,05 = 1111304 rundet op, plus lidt luft).
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1111400, dashboardGzip 166400, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4270: atletens vurdering og note med dato under passet i coachens Programfane (pasNoteLinje i ProgramTab.jsx); maalt samlet 1166869 (+109 over graensen, ca. 200 byte); samletGzipJs 1111200 -> 1111400 (maalt/1,05 = 1111304 rundet op, plus lidt luft).
// ORDRE 4272: naeste uge sendes uden automatisk UDKAST-note og uden foraeldet kg-note (udkastTilAfsendelse, fjernForaeldetKgNote i naesteUgeUdkast.js); maalt samlet 1166987 (+323 over 4262); samletGzipJs 1111200 -> 1111500 (maalt/1,05 = 1111416 rundet op, graense 1167075).
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1111500, dashboardGzip 166400, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4274: fire smaa fund paa Hjem og coachens ugestatus (check-in foer sidste pasdag, mad venter paa kostplan, knapperaekkefoelge, ny uge uden pas) maaltes samlet 1161266; samletGzipJs 1105800 -> 1106000 (maalt/1,05 rundet op).
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1111500, dashboardGzip 166400, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4277: Godkend og send i ét tryk og justeringTekst i ProgramTab/naesteUgeUdkast; maalt samlet 1167090 (+15 over graensen); samletGzipJs 1111500 -> 1111600 (graense 1167180).
// FLETNING 4248p: hoejeste graense af begge sider (samletGzipJs 1111600, dashboardGzip 166400, athleteViewGzip 99446); endelig maaling sidst.
// ORDRE 4278: coachens ulaeste svar staar over det aabne check-in paa Hjem (HomeSession.mjs); maalt samlet 1167137 (+150 over 4272); samletGzipJs 1111500 -> 1111600 (maalt/1,05 = 1111559 rundet op, graense 1167180).
// FLETNING 4248p: samlegren ad (66 grene) maaltes samlet 1178793; samletGzipJs 1114300 -> 1122700 (maalt/1,05 rundet op til naermeste 100, graense 1178835). dashboardGzip maalt 176293, 166500 -> 167900 (graense 176295).
// ORDRE 4325: samlegren af 12 grene minus 4317 maaltes samlet 1179861 (+1026 over graensen 1178835); samletGzipJs 1122700 -> 1123700 (maalt/1,05 rundet op til naermeste 100), dashboardGzip maalt 176325 (+30 over 176295), 167900 -> 168000 (maalt/1,05 = 167929 rundet op).
// ORDRE 4323: 4320 (top set i Program) flettet paa main; maalt samlet 1179072 (+237 over graensen 1178835); samletGzipJs 1122700 -> 1123000 (maalt/1,05 rundet op til naermeste 100, graense 1179150), dashboardGzip uaendret.
// ORDRE 4328: coachens feedback paa et pas i Log (PasFeedback4328.jsx) og kortet paa Hjem maaltes samlet 1180590 (main havde 42 byte luft); samletGzipJs 1122700 -> 1124600 (maalt/1,05 plus plads til kontrolrettelserne).
// ORDRE 4332: samlegren med 4321, 4327 og 4328 maaltes samlet 1181194 (+364 over graensen 1180830); samletGzipJs 1124600 -> 1126900 (maalt plus 2000 = 1183194, /1,05 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4340: samlegren med 4333, 4335, 4336, 4338 og 4339 maaltes samlet 1182364; samletGzipJs 1126900 -> 1128000 (maalt plus 2000 = 1184364, /1,05 rundet op).
// ORDRE 4342: "Se ved passet" paa atletens svar i Indbakke (svarTilPas4342.mjs, CoachScreen, PasFeedback4328) maaltes dashboardGzip 176426 (+26 over 176400); 168000 -> 168100 (maalt/1,05 = 168025 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4351: samlegren med 4343, 4347 og 4349 maaltes dashboardGzip 176546 (+41 over 176505); 168100 -> 168200 (maalt/1,05 = 168139 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4355: "Se ved passet" laeser svaret (seVedPasset i CoachScreen); dashboardGzip maaltes 176612 (+2 over 176610); 168200 -> 168300 (maalt/1,05 = 168202 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4359: coachens x paa video gemmes i video_analyses.coach_dismissed_at (koeens laesning i laesninger.js, skrivning og Fortryd i videoKryds4359.mjs); maalt samlet 1184521 (+121 over graensen 1184400); samletGzipJs 1128000 -> 1128200 (graense 1184610); dashboardGzip maaltes 177031 (+316 over 176715); 168300 -> 168700 (maalt/1,05 = 168601 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4362: hver oplysning et sted paa Kost (Kost i dags Naeste-knap skjules, mens samme maaltid staar aabent i Ugen; signalet aabentIUgen i seUgenSignal.mjs); maalt samlet 1184700 (+90 over graensen 1184610); samletGzipJs 1128200 -> 1128300 (maalt/1,05 rundet op til naermeste 100, graense 1184715), dashboardGzip uaendret.
// ORDRE 4365: atletens video staar ved passet i Log (PasVideo4365.jsx, pasVideo4365.mjs) og svaret under videoen folder ud i Indbakken (CoachScreen.mjs); maalt samlet 1185326 (+716 over graensen 1184610); samletGzipJs 1128200 -> 1128900 (maalt/1,05 = 1128882 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4366: fremgang ét tryk fra øvelsen i passet (createLoeftFremgang i fremgangDom.mjs, knap og panel i sessionView.mjs, RPE i ugeLinje); maalt samlet 1185297 (+687 over graensen 1184610); samletGzipJs 1128200 -> 1128900 (maalt/1,05 = 1128855 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4369: samlegren med 4362, 4365 og 4366 samlet maalt 1186102 (+757 over graensen 1185345); samletGzipJs 1128900 -> 1129700 (maalt/1,05 = 1129621 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4370: coachen ser "Mangler ny kostuge" fra torsdag (kostugeManglerCoach i nyKostuge.mjs, kostMangler i kostKlienter.mjs, lille naesteMandag.mjs); maalt samlet 1185041 (+326 over graensen 1184715); samletGzipJs 1128300 -> 1128700 (maalt/1,05 = 1128611 rundet op til naermeste 100, graense 1185135), dashboardGzip uaendret.
// ORDRE 4370 (fletning med samlegren-4325 efter 4369): maalt samlet 1186276 (+91 over graensen 1186185); samletGzipJs 1129700 -> 1129800 (maalt/1,05 = 1129787 rundet op til naermeste 100, graense 1186290), dashboardGzip uaendret.

// ORDRE 4371: coachen svarer paa videoen ved passet i Log (PasVideo4365.jsx med sendVideoSvar og VIDEO_REPLY_MAX); maalt samlet 1186527 (+1182 over graensen 1185345); samletGzipJs 1128900 -> 1130100 (maalt/1,05 = 1130026 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4373: samlegren-4325 med 4370, 4371 og 4372 samlet maalt 1187491 (+886 over graensen 1186605); samletGzipJs 1130100 -> 1131000 (maalt/1,05 = 1130944 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4374: Fremgang paa coachens atletkort (CoachFremgang4374, genbruger 4366) maalt 1186720 (+535 over graensen 1186185); samletGzipJs 1129700 -> 1130300 (maalt/1,05 = 1130210 rundet op til naermeste 100). Dashboard maalt 177899 (+764; grundlaget ca62ae61 laa paa 177104, 31 under graensen 177135); dashboardGzip 168700 -> 169500 (maalt/1,05 = 169428 rundet op). Lazy import af beregningen sparede kun 67 bytes paa Dashboard og kostede 619 samlet, saa knappen er statisk.
// ORDRE 4376: atletkortets vaegtsnit og kostsnit mod maal (kostUge4297 genbruger 4345's kcalVisning, ingen ny laesning) maaltes samlet 1186235 (+132 over samlegren-4325 1186103, 50 over graensen 1186185) og Dashboard 177238 (+134 over 177104, 103 over 177135); samletGzipJs 1129700 -> 1129800 og dashboardGzip 168700 -> 168800 (maalt/1,05 = 1129748 og 168798 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4377: samlegren-4325 med 4374 og 4376 samlet maalt 1188112 (+562 over graensen 1187550); samletGzipJs 1131000 -> 1131600 (maalt/1,05 = 1131535 rundet op til naermeste 100), dashboardGzip 169500 uaendret (max af 4374 og 4376).
// ORDRE 4382: "Generér næste uge" i coachens Kost & mål (NaesteUge.mjs, naesteUgeModel.mjs; regnemodellen hentes stadig lazy) maalt 1188086 (+536 over graensen 1187550); samletGzipJs 1131000 -> 1131600 (maalt/1,05 = 1131510 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4380: samlegren-4325 med 4379, 4381 og 4382 oven paa 4377 maalt samlet 1188588 (+408 over graensen 1188180); samletGzipJs 1131600 -> 1132000 (maalt/1,05 = 1131989 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4383: naeste maaltid efter raekkefoelge og tid (naesteMaaltid, kbhNu i Kost i dag) maalt 1187913 (+363 over graensen 1187550); samletGzipJs 1131000 -> 1131400 (maalt/1,05 = 1131346 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4384: Naeste traeningsuge i coachens Program (naesteTraeningsuge.js og linjen i ProgramTab.jsx) maalt 1188089 (+539 over graensen 1187550); samletGzipJs 1131000 -> 1131600 (maalt/1,05 = 1131514 rundet op til naermeste 100), dashboardGzip uaendret. Flettes 4382 (ogsaa 1131600) ind, maales igen.
// ORDRE 4386: samlegren-4325 med 4383 og 4384 oven paa 4380 maalt samlet 1189644 (+1044 over graensen 1188600); samletGzipJs 1132000 -> 1133000 (maalt/1,05 = 1132995 rundet op til naermeste 100 giver 1133000), dashboardGzip uaendret.
// ORDRE 4385: lave kcal-maal i Generer naeste uge (proteinPortion.mjs og menuvalg i opskriftUge.mjs; regnemodellen hentes stadig lazy) maalt samlet 1188629 (+1079 over graensen 1187550, +1138 over 4373s maaling); samletGzipJs 1131000 -> 1132100 (maalt/1,05 = 1132028 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4388: samlegren-4325 med 4385 oven paa 4386 maalt samlet 1190712 (+1062 over graensen 1189650); samletGzipJs 1133000 -> 1134100 (maalt/1,05 = 1134011 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4391: Alle saet klaret logger straks og fortryder bagefter (alleSaetKlaret.mjs, alleSaetKoe.mjs, sessionView, sessionModel.withdraw, ProgramTab); maalt foer 1190712, efter 1191820 (+1108); samletGzipJs 1134100 -> 1135100 (maalt/1,05 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4395: "Se dagens kost" under pasknappen paa Hjem (DagensKostKnap i AthleteHome.mjs, readTodayPlan statisk; todayRead laa i grafen via TodayCard) maalt samlet 1190874 (+69 over graensen 1190805); samletGzipJs 1134100 -> 1134200 (maalt/1,05 = 1134166 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4392: coachens video i tre trin (video oeverst i VideoReviewModal, hentes ved visning; retur efter Send i gemOgNaeste) maalt samlet 1191818 (+1106 over samlegren-4325 1190712); samletGzipJs 1134100 -> 1135100 (maalt/1,05 = 1135065 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4393: atletens start (index + AthleteView og deres statiske chunks) maaltes 420824 foer og 303128 efter (lazy gammel Hjem,
// profil, samtale, gammel traeningsskaerm og kostmotoren ude af Hjem); ny graense atletStartGzip 288700 og athleteViewGzip
// 99446 -> 45900 (maalt 48152), begge maalt/1,05 rundet op. samletGzipJs maaltes 1199243 (+8531, samme kode deles nu i flere
// chunks); 1134100 -> 1142200 (maalt/1,05 rundet op). dashboardGzip uaendret (maalt 173428).
// ORDRE 4397: 4392 og 4393 flettet oven paa samlegren-4325 maalt samlet 1200426; samletGzipJs 1142200 -> 1143300 (maalt/1,05 = 1143263 rundet op til naermeste 100), atletStartGzip 288700 -> 289100 (maalt 303471/1,05 rundet op), de andre tal uaendrede
// ORDRE 4399: 4391, 4394 og 4395 oven paa samlegren-4325 med 4397: atletStartGzip maalt 303602 (+47 over graensen 303555), 289100 -> 289200 (maalt/1,05 = 289145 rundet op til naermeste 100); samletGzipJs maalt 1193908, 1143300 -> 1137100 (maalt/1,05 = 1137055 rundet op til naermeste 100), dashboardGzip maalt 174738 og athleteViewGzip maalt 48178 uaendrede.
// ORDRE 4396: antal maaltider efter kcal i coachens Generer (anbefaling og Skift til) maalt samlet 1191076 (+271 over graensen 1190805); samletGzipJs 1134100 -> 1134400 (maalt/1,05 = 1134358 rundet op til naermeste 100), dashboardGzip uaendret.
// ORDRE 4398: coachens start (index + Dashboard og deres statiske chunks) maaltes 507208 foer og 355550 efter (profilens hoved og faner,
// kalender, bibliotek, videogennemgang, kostgenerator og samtale hentes senere; planadapteren ved laesning); ny graense coachStartGzip
// 338700 og dashboardGzip 169500 -> 104900 (maalt 110078), begge maalt/1,05 rundet op. samletGzipJs maaltes 1213409 (+19500, samme kode
// deles nu i flere chunks); 1137100 -> 1155700. athleteViewGzip maaltes 48322 (+144, nye chunknavne i importerne); 45900 -> 46100.
// ORDRE 4402: samlegren-4325 med 4396 og 4398 flettet; maalt samlet 1213706, dashboard 110074, athleteView 48320, atletStart 303394, coachStart 355547; samletGzipJs 1155700 -> 1156000 (maalt/1,05 rundet op til naermeste 100), de andre tal uaendrede
// ORDRE 4401 (atletens start, anden runde): Supabase-lagringen og edge-funktionerne, samtalens controller og programblokkens
// loglaesning hentes med import(); atletStartGzip maaltes 291226 (foer 303395), 289200 -> 277400, og coachStartGzip 348770 (foer
// 355550), 338700 -> 332200, begge maalt/1,05 rundet op. samletGzipJs maaltes 1215949 (+2540, egne smaa chunks), 1155700 -> 1158100.
// ORDRE 4403: samlegren-4325 med 4401 flettet; maalt samlet 1216259, dashboard 110057, athleteView 48384, atletStart 291225, coachStart 348768; samletGzipJs 1158100 -> 1158400 (maalt/1,05 rundet op), de andre tal uaendrede
// ORDRE 4404: coachens ugereview (ugeReview.mjs, UgeReview4404.mjs, Klar til review paa forsiden); maalt foer 1216259, efter 1219851 (+3592); samletGzipJs haeves 1158400 -> 1161800 og dashboardGzip maalt 113536 (foer 110057), 104900 -> 108200 og coachStartGzip maalt 352322 (foer 348768), 332200 -> 335600 (maalt/1,05 rundet op), de andre tal uaendrede
// ORDRE 4405: coachens review-skaerm (UgeReviewSkaerm4405.mjs: en atlet paa en skaerm, Naeste atlet, Markér som set); maalt samlet 1221587 (foer 1219851, +1736); samletGzipJs haeves 1161800 -> 1163500 og dashboardGzip maalt 115272 (foer 113536), 108200 -> 109800 og coachStartGzip maalt 354058 (foer 352322), 335600 -> 337200 (maalt/1,05 rundet op), de andre tal uaendrede
// ORDRE 4408: fremgangsrapport paa skaerm (Maanedsrapport paa atletkortet, linjen paa Hjem, Dine rapporter under Fremgang, PNG paa canvas). Rapporten (4407's laeser, visning, billede) hentes lazy; Hjem har kun en let linje. Maalt mod 4403: samlet 1223206 (+6947), dashboard 110286 (+229), athleteView 48804 (+420), atletStart 291948 (+723), coachStart 349005 (+237); tallene haeves til maalt/1,05 rundet op til naermeste 100.
// ORDRE 4409: samlegren-4325 med 4405 og 4408 flettet; maalt samlet 1228507, dashboard 115505, athleteView 48797, atletStart 291926, coachStart 354309; tallene haeves til maalt/1,05 rundet op til naermeste 100.
// ORDRE 4406: fra ugereview til justeret naeste uge (ugeReviewNaeste4406.mjs: opsummering og forslag i Program-fanen, Justér naeste uge); maalt samlet 1224072 (foer 1221587, +2485); samletGzipJs haeves 1163500 -> 1166000 og coachStartGzip maalt 356488 (foer 354058), 337200 -> 339600.
// ORDRE 4410: samlegren-4325 med 4406 flettet; maalt samlet 1231095, dashboard 113477, athleteView 48787, atletStart 291919, coachStart 356734; tallene haeves til maalt/1,05 rundet op til naermeste 100.
// ORDRE 4411: Justér naeste uge laver ugen, hvis den mangler (ugeReviewLaver4411.mjs, lavNaesteUge i ugeReviewNaeste4406.mjs, den eksisterende copyWeek); maalt samlet 1231507 (foer 1231095, +412); samletGzipJs haeves 1172500 -> 1172900 og coachStartGzip maalt 357148 (foer 356734, +414), 339800 -> 340200 (maalt/1,05 rundet op), de andre tal uaendrede
// ORDRE 4412: smerte et sted paa forsiden (henvisning i ugereviewet, checkinOvenfor fra Kraever dig i dag); maalt samlet 1231421 (foer 1231095, +326); samletGzipJs haeves 1172500 -> 1172800; dashboard maalt 113804 (foer 113477, +327, CoachScreen ligger i chunken), dashboardGzip 108100 -> 108400; coachStart maalt 357060 (foer 356734, +326), coachStartGzip 339800 -> 340100 (maalt/1,05 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4413: fremgangsrapporten henter fasen (kostplanens goal) via createPlanAdapter i den lazy rapportchunk; maalt samlet 1231409 (foer 1231095, +314); samletGzipJs 1172500 -> 1172800 (maalt/1,05 rundet op til naermeste 100), de andre tal uaendrede
// ORDRE 4414: samlegren-4325 med 4411, 4412 og 4413 flettet; maalt samlet 1232152, dashboard 113811, athleteView 48792, atletStart 291922, coachStart 357480; tallene haeves til maalt/1,05 rundet op til naermeste 100.
// ORDRE 4416: en gaeldende kostplan pr. dag (gaeldendePlan.mjs: faelles vaelger for Kost og coachens kostuge, arkivering ved Send uge); maalt samlet 1232636 (foer 1232152, +484); samletGzipJs 1173500 -> 1174000 (maalt/1,05 = 1173939 rundet op til naermeste 100); coachStartGzip maalt 357997 (foer 357480, +517, claudeWeekModel henter vaelgeren), 340500 -> 341000 (maalt/1,05 = 340950 rundet op); de andre tal uaendrede
// ORDRE 4417: kcal mod aftenen (dagmaal i generatoren, maaltidsTider og tidsrum paa atletens kort og hos coachen); maalt samlet 1233113 (foer 1232152, +961); samletGzipJs 1173500 -> 1174500 (maalt/1,05 rundet op til naermeste 100), de andre tal uaendrede
// ORDRE 4418: Kost aabner med I dag (iDag4418.mjs: maaltider i tidsraekkefoelge med klokkeslaet, et tryk = spist, Spis nu; Indkoeb og Ugen som to knapper); maalt samlet 1233763 (foer 1232636, +1127); samletGzipJs 1174000 -> 1175100 (maalt/1,05 = 1175013 rundet op til naermeste 100); de andre tal uaendrede
// ORDRE 4421: samlegren-4421 (4416 til 4419 flettet); maalt samlet 1235238 (main 3945b124 gav 1232152 i 4414, +3086); samletGzipJs 1175100 -> 1176500 (maalt/1,05 = 1176418 rundet op til naermeste 100), dashboardGzip maalt 113825, 108400 -> 108500 (maalt/1,05 = 108405 rundet op), de andre tal uaendrede. Se plan/4421/TJEK.md.
// ORDRE 4419: kost foreslaar kun retter fra ugens indkoeb (kunIndkoeb4419.mjs, uge-linje i Ugen, ugeoverskrift paa Indkoeb); maalt samlet 1232670 (foer 1232152, +518); samletGzipJs haeves 1173500 -> 1174000 (maalt/1,05 rundet op til naermeste 100), de andre tal uaendrede
// ORDRE 4420: koblet aftensmad i coachens Generér (kobletAften4420.mjs, husstandens ret og kandidater); maalt samlet 1234333 (+1220); samletGzipJs 1174500 -> 1175600 (maalt/1,05 rundet op til naermeste 100), de andre tal uaendrede
// ORDRE 4426: efterUgensSlut (ugeSlut.mjs) i planAdapter, saa Hjem og Kost i dag ingen plan har efter den sendte uges slut; maalt samlet 1232252 (foer 1232152, +100); samletGzipJs haeves 1173500 -> 1173600 (maalt/1,05 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4427: samlegren-4421 med 4420 og 4426; maalt samlet 1236590 (4421 alene 1235238, +1352); samletGzipJs 1176500 -> 1177800 (maalt/1,05 = 1177705 rundet op til naermeste 100), atletStartGzip maalt 292021, 278100 -> 278200 (maalt/1,05 = 278115 rundet op), de andre tal uaendrede. Se plan/4427/TJEK.md.
// ORDRE 4424: samlegren-4421 flettet over kost-valg-model-4423 plus atletens valg af retter (VaelgRetter4424.mjs, vaelgModel4424.mjs, valg4423 i atletens Kost) og coachens linje (kostValg4424.mjs, modellen med lazy import, ellers voksede coachStartGzip 6 KB til 363918); maalt samlet 1242155 (4427 gav 1236590, +5565), dashboardGzip 114162, athleteViewGzip 48850, coachStartGzip 358389; tallene saettes til maalt/1,05 rundet op til naermeste 100: samletGzipJs 1177800 -> 1183100, dashboardGzip 108500 -> 108800, athleteViewGzip 46500 -> 46600, coachStartGzip 341000 -> 341400.
// ORDRE 4432: samlegren-4421 med 4423, 4424 og 4429 flettet (4429 laegger valg4423 til mindst 2 retter og loft paa oensker); maalt samlet 1242504 (+249 over graensen 1242255); samletGzipJs 1183100 -> 1183400 (maalt/1,05 = 1183337 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4431: flaget aften fra antalTilGenerer og aftenpraeferencen i kostgeneratoren; maalt samlet 1237232 (+642 over samlegren-4421); samletGzipJs 1177800 -> 1178400 (maalt/1,05 = 1178317 rundet op til naermeste 100), de andre tal uaendrede. Se plan/4431/TJEK.md.
// ORDRE 4433: samlegren-4421 med 4431 flettet (aftenandel med flag); maalt samlet 1243135 (+565 over graensen 1242570); samletGzipJs 1183400 -> 1184000 (maalt/1,05 = 1183938 rundet op til naermeste 100), de andre tal uaendrede. Se plan/4433/TJEK.md.
// ORDRE 4435: samlegren-4421 med 4434 flettet (valglinje og retkort i vaelgeskaermen); maalt samlet 1243205 (+5 over graensen 1243200); samletGzipJs 1184000 -> 1184100 (maalt/1,05 = 1184005 rundet op til naermeste 100), de andre tal uaendrede. Se plan/4435/TJEK.md.
// ORDRE 4430: kost-valg-to-4429 med kost-vaelg-4424 flettet ind gav samlet 1242503 foer 4430 (roed foer ordren, graense 1242255); coachens Generer med 2 til 3 retter (coachValg4423 og valg4423 i kostplan-editoren) og afsendelsen af retterne gav maalt 1246699 (+4196); samletGzipJs saettes til maalt/1,05 rundet op til naermeste 100 plus 100 for hashvariation: 1183100 -> 1187500.
// ORDRE 4438: samlegren-4421 med 4430 flettet (Generer laver valg); maalt samlet 1247415 (+4310 over 4435-tallet 1243205); samletGzipJs 1184100 -> 1188100 (maalt/1,05 = 1188014 rundet op til naermeste 100), de andre tal uaendrede. Se plan/4438/TJEK.md.
// ORDRE 4425: atleten tilpasser dagen (variation4425.mjs og DagensVariation4425.mjs i Kost i dag, coachens kostVariation4425.mjs med lazy import af modellen); maalt samlet 1250912 (4424 maalte 1242155, +8757); samletGzipJs 1183100 -> 1191400 (maalt/1,05 = 1191345 rundet op til naermeste 100); dashboardGzip maalt 114605 (coachens linje i AthleteOverview og CoachScreen), 108800 -> 109200 (maalt/1,05 = 109148); athleteViewGzip maalt 48966 (Tilpas i Kost i dag), 46600 -> 46700 (maalt/1,05 = 46634); atletStartGzip maalt 292215, 278200 -> 278300 (maalt/1,05 = 278300); coachStartGzip maalt 358831, 341400 -> 341800 (maalt/1,05 = 341744)
// ORDRE 4436: coachens Kost-fane viser atletens valg og oensker (KostCoachValg4436.mjs i KostTab-chunken, model med dynamisk import); maalt samlet 1244273 (+1138 over 4433); samletGzipJs 1184000 -> 1185100 (maalt/1,05 = 1185022 rundet op til naermeste 100), de andre tal uaendrede
// ORDRE 4437: valglinjen med dagchips og "valg N af M"; maalt samlet 1243419; samletGzipJs 1184100 -> 1184300 (maalt/1,05 = 1184209 rundet op til naermeste 100), de andre tal uaendrede
// ORDRE 4439: coachens retter i den lokale kladde, Fortryd efter Kun denne ret og gram i ret 2 og 3 (controller.mjs, view.mjs, portalModel.mjs) gav maalt 1247471 (+772 over 4430s 1246699); samletGzipJs saettes til maalt/1,05 rundet op til naermeste 100 plus 100 for hashvariation: 1187500 -> 1188200. Se plan/4439/TJEK.md.
// ORDRE 4443: samlegren-4421 med 4425, 4436, 4437, 4439 og 4440 flettet; maalt samlet 1255938; samletGzipJs 1191400 -> 1196200 (maalt/1,05 = 1196131 rundet op til naermeste 100), de andre tal uaendrede. Se plan/4443/TJEK.md.
// ORDRE 4441: knappen "Vaelg ... til tir, tor, loer (N af M valgt)" under retterne og andreDagtyper/naesteTrin; maalt samlet 1243790 (+371 mod 4437); samletGzipJs 1184300 -> 1184600 (maalt/1,05 = 1184562 rundet op til naermeste 100), de andre tal uaendrede
// ORDRE 4442: byttet maaltid og spist ude logges med et tryk (logPost og bundgraense i variation4425.mjs, Kost i dag); maalt samlet 1251648 (4425 maalte 1250912, +736); samletGzipJs 1191400 -> 1192100 (maalt/1,05 = 1192046 rundet op til naermeste 100)
// ORDRE 4448: samlegren-4421 med 4441 og 4442 flettet; maalt samlet 1256999 (+1061 over 4443s 1255938); samletGzipJs 1196200 -> 1197300 (maalt/1,05 = 1197143 rundet op til naermeste 100 plus 100 for hashvariation), de andre tal uaendrede. Se plan/4448/TJEK.md.
// ORDRE 4444: ugen fra Claude faar 2 til 3 retter pr. maaltid ved Send uge (claudeValg4444.mjs, hentet med import() ved afsendelse, saa coachStartGzip er uaendret) gav maalt 1248838 (+1367 over 4439s 1247471); samletGzipJs saettes til maalt/1,05 rundet op til naermeste 100 plus 100 for hashvariation: 1188200 -> 1189500. coachStartGzip maalt 358609 (+139 over graensen af import()-stien og laesUge i claudeWeekModel.mjs) saettes 341400 -> 341700 efter samme regel. Se plan/4444/TJEK.md.
// ORDRE 4447: coachens Generer faar atletens oensker (controller.mjs, PortalPlan.mjs, valg4423.mjs) og loftet paa 10 oensker (vaelgModel4424.mjs); maalt samlet 1256680 (+742 over 4443s 1255938); samletGzipJs saettes til maalt/1,05 rundet op til naermeste 100 plus 100 for hashvariation: 1196200 -> 1197000, de andre tal uaendrede. Se plan/4447/TJEK.md.
// ORDRE 4451: samlegren-4421 med 4444 og 4447 flettet; maalt samlet 1259125 (+2126 over 4448s 1256999; se plan/4451/TJEK.md); samletGzipJs 1197300 -> 1199300 (maalt/1,05 = 1199167 rundet op til naermeste 100 plus 100 for hashvariation), de andre tal uaendrede
// ORDRE 4445: coachens Kost-fane viser atletens tilpassede dage (KostCoachDag4445 i ClaudeWeek og KostFaneUge, modellen lazy); maalt samlet 1257020 (+1082 fra 1255938); samletGzipJs 1196200 -> 1197200 (maalt/1,05 rundet op til naermeste 100), de andre tal uaendrede.
// ORDRE 4449: trin, Vaelg denne og Log som spist i kostens vaelger; maalt samlet 1257615 (+616 over 4448s 1256999); samletGzipJs 1197300 -> 1197900 (maalt/1,05 = 1197729 rundet op til naermeste 100 plus 100 for hashvariation), de andre tal uaendrede.
// ORDRE 4454: samlegren-4421 med 4452, 4445 og 4449 flettet; maalt samlet 1260812 (+1687 over 4451s 1259125; se plan/4454/TJEK.md); samletGzipJs 1199300 -> 1200900 (maalt/1,05 = 1200773 rundet op til naermeste 100 plus 100 for hashvariation), de andre tal uaendrede
// ORDRE 4453: Vaelg dine retter uden hel uge og de valgte retter i Faerdig; maalt samlet 1257442 (+443 over 4448s 1256999) i 4453; flettet i 4460, graensen saettes efter maaling af den samlede gren (plan/4460/TJEK.md).
// ORDRE 4462: Indkoeb paa Kost i dag taeller samme dage som Faerdig (valgetsDage, vedValg, note om andre dage); maalt samlet 1257878 (+436 over 4453s 1257442); samletGzipJs 1197700 -> 1198100 (maalt/1,05 = 1197979 rundet op til naermeste 100 plus 100 for hashvariation), de andre tal uaendrede.
// ORDRE 4461: kostvaelgeren aabner paa i morgen (startTrin, dagChip) og Til-knappen faar Vaelg dennes form; maalt samlet 1257830 (+215 over 4449s 1257615); samletGzipJs 1197900 -> 1198100 (maalt/1,05 = 1197934 rundet op til naermeste 100 plus 100 for hashvariation), de andre tal uaendrede.
// ORDRE 4464: samlegren-4421 med 4462 og 4461 flettet; maalt samlet 1261350 (+405 over 4460s tal); samletGzipJs 1200900 -> 1201400 (maalt/1,05 = 1201286 rundet op til naermeste 100 plus 100 for hashvariation), de andre tal uaendrede. Se plan/4464/TJEK.md.
// ORDRE 4450: loggetRaekkeFor (friPulje.mjs) og anslaaet.mjs i Kost i dag og kosthistorikken; atletStartGzip maalt 292312 (+97 over graensen 292215), 278300 -> 278400 (maalt/1,05 = 278392 rundet op til naermeste 100), de andre tal uaendrede.
// ORDRE 4463: coachens maaltidslinje bruger erAnslaaet; maalt samlet 1257266 (+101 over graensen); samletGzipJs 1197300 -> 1197500 (maalt/1,05 = 1197396 rundet op til naermeste 100 plus 100).
// ORDRE 4466: samlegren-4421 med 4450 (4463) og 4465 flettet; maalt samlet 1261573 (+223 over 4464s grænse-tal 1261350); samletGzipJs 1201400 -> 1201600 (maalt/1,05 = 1201498 rundet op til naermeste 100 plus 100 for hashvariation), atletStartGzip maalt 292303, 278300 -> 278400 (maalt/1,05 = 278384 rundet op); de andre tal uaendrede. Se plan/4466/TJEK.md.
// ORDRE 4470: kostvaelgerens to omfangsknapper (Alle dage med denne ret / Kun i morgen) i VaelgRetter4424 og vaelgModel4424; maalt samlet 1261944 (+264 over graensen 1261680); samletGzipJs 1201600 -> 1202000 (maalt/1,05 = 1201852 rundet op til naermeste 100 plus 100 for hashvariation), de andre tal uaendrede.
// ORDRE 4471: coachens linje over Send uge (claudeUgeRaekker/valgLinje i den allerede indlæste coach-del); maalt samlet 1261990 (+310 over 4466s grænse); samletGzipJs 1201600 -> 1201900; coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4473: 4470 og 4471 flettet i samlegren-4421; maalt samlet 1262391 (maalt/1,05 = 1202277 rundet op til naermeste 100 plus 100); samletGzipJs 1201900 -> 1202400, atletStartGzip maalt 292315 (278400 uaendret), coachStartGzip maalt 359116 (342100 uaendret).
// ORDRE 4474: vaelgerens indgang oeverst i I dag-kortet (VaelgIndgang4474.mjs, pladsen i KostIDag); maalt samlet 1262052 (+372 over graensen 1261680); samletGzipJs 1201600 -> 1202100 (maalt/1,05 = 1201954 rundet op til naermeste 100 plus 100 for hashvariation), de andre tal uaendrede.
// ORDRE 4475: kommendeDage tager næste uge med efter i morgen (lørdag til søndag); atletStartGzip maalt 292321 (+1 over graensen 292320), 278400 -> 278500 (maalt/1,05 = 278401 rundet op), de andre tal uaendrede.
// ORDRE 4479: 4474, 4475 og 4478 flettet i samlegren-4421; maalt samlet 1262922 (maalt/1,05 = 1202783 rundet op til naermeste 100 plus 100 for hashvariation); samletGzipJs 1202400 -> 1202900, atletStartGzip 278500 proeves i samme koersel, de andre uaendrede.
// ORDRE 4605: fælles byggeklodser (src/tema/byggeklodser.mjs) på Hjem, Pas, Kost og Fremgang; maalt samlet 1264203 (+1158 over graensen 1263045, under ordrens 2 KB); samletGzipJs 1202900 -> 1204200 (maalt/1,05 = 1204003 rundet op til naermeste 100 plus 100 for hashvariation), atletStartGzip maalt 293373 (+948 over graensen 292425) 278500 -> 279600 (maalt/1,05 = 279403 rundet op plus 100), coachStartGzip maalt 360191 (+986 over graensen 359205) 342100 -> 343200 (maalt/1,05 = 343039 rundet op plus 100); byggeklodserne ligger i delt-start (+1039), de andre tal uaendrede.
const TAL = { samletGzipJs: 1204200, dashboardGzip: 109200, athleteViewGzip: 46700, atletStartGzip: 279600, coachStartGzip: 343200 }
// ORDRE 4280: pasnotens pas og dag i coachens Forside-raekke (noteRaekkeTekst i CoachScreen); maalt samlet 1167012 (+42 over graensen); samletGzipJs 1111400 -> 1111500 (maalt/1,05 = 1111440 rundet op); dashboardGzip maalt 174798 (+78 over graensen), 166400 -> 166500.
// ORDRE 4289: Generer holder det valgte antal maaltider (holderAntal og snackMin i generator/index.mjs); maalt samlet 1166585 (+35 over graensen); samletGzipJs 1111000 -> 1111100 (maalt/1,05 rundet op), dashboardGzip uaendret.
// ORDRE 4298: valget Antal maaltider ved Generer (PortalPlan.mjs) og holdAntal i generatoren (index.mjs, hoejeMaal.mjs); maalt samlet 1166922 (+267 over graensen); samletGzipJs 1111100 -> 1111400 (maalt/1,05 rundet op), dashboardGzip uaendret.
// ORDRE 4284: fletning af 4276 (pasNoteLinje, venterKategorier) oven paa 4277; samletGzipJs 1111600 -> 1111800 (4270-tilvaekst ca. 200 byte).
// ORDRE 4284 (efter): fast Godkend og send-række, uge-gemt-lytter og udenFjernedeGrunde; maalt samlet 1167603 (+213 over graensen 1167390); samletGzipJs 1111800 -> 1112100 (maalt/1,05 = 1112003 rundet op, plus lidt luft); dashboardGzip 166400 -> 166500 (maalt 174765, /1,05 = 166443 rundet op).
// ORDRE 4286: ugenote foldet til en linje, kg-felt paa top set og Tilbage til Hjem i enkel visning (EnkelUge, ProgramEnkel); maalt samlet 1164744 (+714 over graensen 1164030); samletGzipJs 1108600 -> 1109300 (maalt/1,05 rundet op til naermeste 100, graense 1164765), dashboardGzip uaendret.
// ORDRE 4291: coachens atletkort faar ugens vaegt fra en samlet laesning af vejninger (coachVaegt4291.mjs i CoachScreen); maalt 1166634 (+84 over); samletGzipJs 1111000 -> 1111100 og dashboardGzip maalt 173138 (+203 over),
// 164700 -> 164900 (maalt/1,05 rundet op). En lazy chunk blev proevet: Dashboard sparede kun 81 bytes, og samlet voksede 507 bytes.
// ORDRE 4292: ulaest besked og videosvar staar et sted paa Hjem (EnkelUge, HomeSession, AthleteHome); maalt samlet 1164855 (+90 over graensen 1164765); samletGzipJs 1109300 -> 1109400 (maalt/1,05 rundet op til naermeste 100, graense 1164870), dashboardGzip uaendret.
// ORDRE 4243: raadsfilteret, fangst af kastet netfejl og Faelles foerst naar svaret er kendt maaltes samlet 1158158; samletGzipJs 1103000 -> 1103100 (maalt/1,05 rundet op).
// FLETNING 4293: familie-390-aftensmad-4268 (4266, 4243) flettet ind i kost-et-sted-4283; graensen fra 4283 (1111000) beholdes og maales i suiten.
// ORDRE 4297: atletkortets kostlinje (kostUge4297.mjs i coachWorkspaceModel, genbruger Kost & maals nutritionWeek, ingen ny laesning);
// maalt 1167151 (+496 over); samletGzipJs 1111100 -> 1111600 og dashboardGzip maalt 173285 (+140 over), 164900 -> 165100
// (maalt/1,05 rundet op). Lazy import blev ikke proevet igen: 4291 viste, at en lazy chunk goer samlet stoerre.
// ORDRE 4300: top set fremgang over uger i enkel visning (enkelTopFremgang, EnkelUge genbruger 4228s topSetFremgang, som nu deles mellem passet og enkel visning); maalt samlet 1166338 (+1573 over graensen 1164765); samletGzipJs 1109300 -> 1110800 (maalt/1,05 rundet op til naermeste 100, graense 1166340), dashboardGzip uaendret.
// ORDRE 4300 kontrol: afkrydsede saet taeller som loeftet i enkel visning (enkelTopFremgang); maalt samlet 1166374 (+34 over graensen 1166340); samletGzipJs 1110800 -> 1110900 (graense 1166445), dashboardGzip uaendret.
// ORDRE 4303: atletkortets videolinje (videoVenter4303.mjs i coachWorkspaceModel og en knap i AthleteCard, genbruger forsidens videoraekker,
// ingen ny laesning); maalt 1167501 (+321 over); samletGzipJs 1111600 -> 1111950; dashboardGzip maalt 173636 (+281 over), 165100 -> 165400 (maalt/1,05 rundet op).
// ORDRE 4304: taette varer ved hoeje maal med valgt antal (TILBEHOER_HOLD, PASSER, noeddeloft i hoejeMaal.mjs og valget af den taette plan i index.mjs); maalt samlet 1167688 (+718 over graensen); samletGzipJs 1111400 -> 1112100 (maalt/1,05 rundet op), dashboardGzip uaendret.
// ORDRE 4303: atletkortets videolinje (videoVenter4303.mjs i coachWorkspaceModel og en knap i AthleteCard, genbruger forsidens videoraekker,
// ingen ny laesning); maalt 1167501 (+321 over); samletGzipJs 1111600 -> 1111950; dashboardGzip maalt 173636 (+281 over), 165100 -> 165400 (maalt/1,05 rundet op).
// ORDRE 4306: fletning af 4300 og 4297, den hoejeste graense er beholdt. 4300 og 4297 haevede hver sin graense paa hver sin gren
// (+1500 og +500); sammen er de over: fletningen alene maalt 1169914, med 4306s atletkort 1169415 (4306 laegger intet maalbart til,
// forskellen er gzip-stoej). samletGzipJs 1111600 -> 1114300 (1169914/1,05 rundet op til naermeste 100, graense 1170015).
// dashboardGzip: fletningen alene under graensen; med 4306 maalt 173490 (+135 over graensen 173355), fordi coachWorkspaceModel nu
// importerer fremgang4306.mjs med 4300s topSetUger/topSetLinje (genbrug i stedet for ny beregning); 165100 -> 165300 (maalt/1,05 rundet op).
// ORDRE 4292: ulaest besked og videosvar staar et sted paa Hjem (EnkelUge, HomeSession, AthleteHome); maalt samlet 1164855 (+90 over graensen 1164765); samletGzipJs 1109300 -> 1109400 (maalt/1,05 rundet op til naermeste 100, graense 1164870), dashboardGzip uaendret.
// ORDRE 4300: top set fremgang over uger i enkel visning (enkelTopFremgang, EnkelUge genbruger 4228s topSetFremgang, som nu deles mellem passet og enkel visning); maalt samlet 1166338 (+1573 over graensen 1164765); samletGzipJs 1109300 -> 1110800 (maalt/1,05 rundet op til naermeste 100, graense 1166340), dashboardGzip uaendret.
// ORDRE 4300 kontrol: afkrydsede saet taeller som loeftet i enkel visning (enkelTopFremgang); maalt samlet 1166374 (+34 over graensen 1166340); samletGzipJs 1110800 -> 1110900 (graense 1166445), dashboardGzip uaendret.
// ORDRE 4307: 4292 og 4300 samlet; samletGzipJs hoejeste af de to plus 4292s +100 (graense efter maaling).
// ORDRE 4308: tre blandingsregler (underligBlanding i hoejeMaal.mjs, baelgloft og valget mellem to veje i index.mjs); maalt samlet 1168148 (+443 over graensen 1167705), tallet haeves 500 byte.
// ORDRE 4309: 4302 og 4303 flettet (hver for sig under grænsen, sammen 173694, +24 over) plus maerket "Video venter" i Dine atleter
// (genbruger videoVenter4303.mjs, ingen ny laesning); dashboardGzip maalt 173874 (+204 over), 165400 -> 165600 (maalt/1,05 rundet op).
// ORDRE 4310: samling af 4302, 4303 og 4306, hoejeste graense af de tre beholdt; dashboardGzip maalt 173924 (+254 over 173670), 165400 -> 165700 (maalt/1,05 rundet op).
// ORDRE 4311: intet paalaeg i soedt maaltid (PAALAEG, SOED og soedtMaaltid i underligBlanding, PASSER for honning og noedder i hoejeMaal.mjs); maalt samlet 1168540 (+310 over graensen 1168230), tallet haeves 400 byte.
// ORDRE 4317: 4309 flettet ind i 4310 (maerket i Dine atleter er nu atletkortets videolinje over folden, ordet hentes et sted);
// samletGzipJs maalt 1170036 (+21 over 1170015), 1114300 -> 1114400; dashboardGzip maalt 174112 (+127 over 173985), 165700 -> 165900 (maalt/1,05 rundet op til naermeste 100); coachStartGzip maalt 359109 (342000 -> 342100).
// ORDRE 4320: Alle saet i saettenes raekke og top set i Programs enkle visning (ProgramEnkel bruger Hjems readHomeLastSets, som nu deles); maalt samlet 1166802 (+252 over graensen 1166550); samletGzipJs 1111000 -> 1111300 (maalt/1,05 rundet op til naermeste 100, graense 1166865), dashboardGzip uaendret.
// FLETNING 4323: 4320 flettet paa main 51f24493; 4320s TAL-linje (1111300) erstattes af mains, som haeves under ORDRE 4323 ovenfor.
const MARGEN = 1.05

// ORDRE 3057: chunks hentet ved start og deres statiske imports (import() tæller ikke).
const statiskeImports = (mappe, start) => {
  const set = new Set()
  const besoeg = (f) => {
    if (set.has(f)) return
    set.add(f)
    for (const m of readFileSync(join(mappe, f), 'utf-8').matchAll(/(?:from|import)\s*["']\.\/([^"']+\.js)["']/g)) besoeg(m[1])
  }
  besoeg(start)
  return [...set]
}

test('samlet gzip-JS og skærmenes chunks er højst 5 % over maalingen fra 2566r', { timeout: 240000 }, () => {
  const ud = mkdtempSync(join(tmpdir(), 'entropi-bundle-'))
  try {
    execFileSync(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', ud, '--emptyOutDir'], { cwd: ROOT, stdio: 'pipe' })
    const filer = readdirSync(join(ud, 'assets')).filter(f => f.endsWith('.js'))
    // ORDRE 3057: atletens start (index + AthleteView) må ikke hente coachens delte chunk, og coachens start ikke atletens.
    const fil = navn => filer.find(f => f.startsWith(navn + '-'))
    for (const navn of ['index', 'AthleteView', 'Dashboard', 'delt-coach', 'delt-atlet']) assert.ok(fil(navn), `${navn}-*.js blev ikke fundet i bygget`)
    const assets = join(ud, 'assets')
    const indgang = statiskeImports(assets, fil('index'))
    const atletStart = [...indgang, ...statiskeImports(assets, fil('AthleteView'))]
    const coachStart = [...indgang, ...statiskeImports(assets, fil('Dashboard'))]
    assert.deepEqual(atletStart.filter(f => f.startsWith('delt-coach-')), [], `atletens start henter delt-coach: ${atletStart.join(', ')}`)
    assert.deepEqual(coachStart.filter(f => f.startsWith('delt-atlet-')), [], `coachens start henter delt-atlet: ${coachStart.join(', ')}`)
    // ORDRE 4398: coachens samtale hentes senere; coachens start henter kun den lille samtale-coach, ikke delt-samtale.
    assert.deepEqual(coachStart.filter(f => f.startsWith('delt-samtale-')), [], `coachens start henter delt-samtale: ${coachStart.join(', ')}`)
    // ORDRE 4393: atletens dele, der hentes senere (gammel Hjem, Mig, gammel traeningsskaerm, Samtale), maa heller ikke hente delt-coach.
    for (const navn of ['HjemTab', 'ProfilePage', 'TrainingFullscreen', 'delt-samtale']) {
      assert.ok(fil(navn), `${navn}-*.js blev ikke fundet i bygget`)
      const senere = statiskeImports(assets, fil(navn))
      assert.deepEqual(senere.filter(f => f.startsWith('delt-coach-')), [], `${navn} henter delt-coach: ${senere.join(', ')}`)
    }
    const gz = f => gzipSync(readFileSync(join(ud, 'assets', f))).length
    const sum = filer.reduce((a, f) => a + gz(f), 0)
    const af = navn => filer.filter(f => f.startsWith(navn + '-')).reduce((a, f) => a + gz(f), 0)
    const maal = { samletGzipJs: sum, dashboardGzip: af('Dashboard'), athleteViewGzip: af('AthleteView'), atletStartGzip: [...new Set(atletStart)].reduce((a, f) => a + gz(f), 0), coachStartGzip: [...new Set(coachStart)].reduce((a, f) => a + gz(f), 0) }
    for (const [navn, grænse] of Object.entries(TAL)) {
      assert.ok(maal[navn] > 0, `${navn} blev ikke fundet i bygget`)
      assert.ok(maal[navn] <= Math.round(grænse * MARGEN), `${navn} er ${maal[navn]} bytes, over grænsen ${Math.round(grænse * MARGEN)} (tal ${grænse} + 5 %). Hent tungt kode ind med lazy import, eller hæv tallet med begrundelse.`)
    }
  } finally {
    rmSync(ud, { recursive: true, force: true })
  }
})
