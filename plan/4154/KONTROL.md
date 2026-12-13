KONTROL 4154: FAIL

## Kørt
- Diff 01482a15..HEAD gennemlæst plus VEJEN.md. Kun atletens film/upload-filer (public/vcFilmFraPas.mjs, videocoach.html, homeSessionBridge, sessionView, filmSendt4154) og prøver/e2e/plan. AthleteView.jsx og Dashboard er ikke rørt. Ingen coachfiler, ingen nøgler eller atletnavne set.
- Enhedsprøver (6 filer): 5 filer grønne (24 pass, 0 fail), men src/u4UploadRetry.test.js: 8 pass, 1 FAIL ("U4 3: afbrudt forbindelse ... nyt forsøg sender", linje 125: saveBtn.hidden er true, forventet false). Samme fil er grøn på urørt base (9 pass).
- e2e EFTER (4154, tre forsøg): rød hver gang, ingen "OK". Fejl: spec linje 106 "atleten ser at videoen sendes" (tekstmængden under Prøv igen er tom, sendingen er færdig før 100 ms-polling ser "Sender ..."). Trin 1-4 (pas, forkert fil, video valgt, afbrudt net med PRØV IGEN) gik igennem.
- e2e FØR (4154-foer): rød som forventet, linje 59: forkert fil giver "Formatet understøttes ikke ... (typisk HEVC)" i stedet for "Det er ikke en video ...".
- Processer: spec'en lukker egne (node/vite med PID printet), ingen af mine node-processer kører bagefter.

## Kodefund (reelle)
1. Regression: videocoach.html i vcAthleteUploadAndGo kalder `window.vcFilmSendt?.()` inde i try, efter setAthleteState('sent'). I u4UploadRetry-prøvens vm findes `window` ikke, så der kastes ReferenceError, som fanges som uploadfejl (knappen skjules, "Ikke sendt"). Rettelse: `globalThis.vcFilmSendt?.()` eller `typeof window !== 'undefined' && ...`, og gerne i egen try/catch, så en fejl i markeringen aldrig kan vise "Ikke sendt" efter en vellykket upload (i browser findes window, så det er primært et prøvebrud, men robusthed mangler).
2. e2e-spec'en er ustabil/for hurtig på trinnet "fremdrift under Prøv igen": sendingen er over på under 100 ms i mocken. Enten sænk mocken (forsinkelse på upload) eller læs en tilstandslog (MutationObserver) i stedet for polling. Som skrevet kan den ikke afslutte med OK her (3 af 3 røde).
3. Ellers ingen fejl: markeringen gemmes pr. atlet+pas+øvelse (athleteId, sessionId, exerciseId), 18 t, kontekst 15 min og fjernes ved sendt; Send til coach-knappen er låst under sending (ingen dobbeltsend) og oprettes kun i atletvisningen (VC_ATHLETE_INSTANT && bridge), ikke i coachens. Kendt grænse (lokal markering) er beskrevet i VEJEN.md.

## Billeder (390 px, kontrol/efter og producentens billeder-efter)
- kontrol/efter/04-video-valgt.png: "Send til coach" synlig og hel i bunden, øvelse Squat valgt, ingen afskåret tekst.
- kontrol/efter/03-forkert-fil.png: "Det er ikke en video. Vælg en videofil (fx .mp4 eller .mov) fra kamerarullen." forståelig og hel.
- kontrol/efter/05-afbrudt-net.png: "Ikke sendt · Prøv igen. Videoen er stadig valgt ... Årsag ..." og knappen PRØV IGEN; forståelig, men teksten fylder boksen tæt og knappen sidder lige under kanten (let trang, ikke afskåret).
- billeder-efter/07-tilbage-i-passet.png (producentens): "Video sendt til coach ✓ · sæt 1" under Film sættet, tydelig.
- Mine billeder nåede ikke trin 06 (sendt) pga. e2e-fejlen; "Sendt til din coach ✓" er kun set i producentens log/billede 06, ikke selv bekræftet. Ingen vandret scroll set.

## Anbefaling
Ret punkt 1 (en linje), gør e2e-trinnet robust (punkt 2), kør de seks prøvefiler og e2e igen. Resten er i orden.
