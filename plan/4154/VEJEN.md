# 4154: atleten filmer sættet hele vejen (mock, 390 px)

Gået med en rigtig videofil (ffmpeg-testklip, 2 s, 480x854, ingen person) og en tekstfil.
Før: `plan/4154/gaa-vejen.mjs`, billeder i `billeder-foer/`, og den nye e2e mod den urørte kode, billeder i `billeder-foer-e2e/`.
Efter: `e2e/atlet-film-hele-vejen-4154.spec.mjs`, billeder i `billeder-efter/`.

## Før (kost-coach-samlet-20261213-h, 01482a15)
1. Hjem, Start dagens pas: atleten ser "Squat", "Sæt 1 af 4" og den store knap "Film sættet".
2. Film sættet: passet lukker, og videosiden åbner med "Optag eller vælg video" og en foldet guide.
3. Tekstfil valgt (accept=video/* kan omgås via "Alle filer"): atleten ser "Formatet understøttes ikke på denne enhed (typisk HEVC) ...". Det er forkert. Filen er ikke en video, og beskeden forsvinder efter 10 s.
4. Rigtig video valgt: videoen står klar, men øvelsen står som "Øvelse?", selv om atleten kom fra Squat i passet. Knapperne er kun Afspil og "Vælg øvelse først".
5. Der er ingen "Send til coach". Den kommer først efter Sæt start her, skivevalg og en vellykket sporing. Mister sporingen skiven på et rigtigt klip, kan atleten ikke sende videoen. Det er bruddet: klippet kommer aldrig frem til coachen.
6. Sendingen skrev "Sender video (0.0 MB)" for et lille klip, med punktum.
7. Efter sendt og lukning står passet på samme sæt, men intet viser, at sættet er filmet og sendt.

## Efter (gren atlet-film-hele-vejen-4154)
1. Pas og Film sættet som før. Passet skriver øvelse og sæt til videosiden. Appens videovej er uændret.
2. Tekstfil: "Det er ikke en video. Vælg en videofil (fx .mp4 eller .mov) fra kamerarullen." Intet åbnes, og den forrige video bliver valgt.
3. Rigtig video: øvelsen er valgt (Squat), og "Send til coach" står i bunden ved siden af stangbanen. Stangbanen er et frivilligt ekstra. Knappen er låst, mens der sendes, så et dobbelttryk sender ikke to gange.
4. Afbrudt net (mocken lukker forbindelsen ved hver upload): "Ikke sendt · Prøv igen. Videoen er stadig valgt, så du skal ikke vælge den igen. ... Forbindelsen blev afbrudt." og knappen PRØV IGEN. Intet er gemt, og klippet er stadig valgt.
5. Prøv igen med net: "Sender video (0,1 MB). Bliv på skærmen, til den er sendt." Derefter "Sendt til din coach ✓ kl. HH.MM. Din coach gennemgår den. Feedbacken kommer i Beskeder under Teknik & løft." og "Se i Beskeder". Der er præcis én række med lift squat og ét klip i lageret.
6. Med ✕ tilbage i passet, samme sæt: "Video sendt til coach ✓ · sæt 1" står under Film sættet. Der er ingen vandret scroll.

## For stor fil
Grænsen og teksten er uændrede. Over 50 MB (200 MB med videolageret) står der "Videoen er større end 50 MB. Optag et kortere klip eller i lavere kvalitet (fx 1080p), og send igen." før noget sendes. Det er prøvet i eksisterende prøver (src/u4UploadRetry.test.js, src/videoLangeKlip.test.mjs). Der er ingen ny e2e, for et klip over 50 MB, som Chromium kan afspille, er for tungt til køen.

## Fremdrift
Med videolageret (VITE_VIDEOLAGER_URL) står der målt fremdrift "Sender video: X af Y MB" (2441v). Reservevejen via Supabase giver ingen tal. Der står "Sender video (X MB) ..." og efter 20 s "Nettet er langsomt". Det er uændret.

## Kendt grænse
Markeringen i passet ligger lokalt på telefonen (localStorage, 18 timer), ikke på serveren. På en anden telefon ses den ikke. Konteksten fra passet gælder 15 min og fjernes, når klippet er sendt.
