# 4103 TJEK: ufanget "Traeningskonteksten kan ikke laengere gemme" ved andet login

Aarsag (en linje): fetchAthleteFromServer i src/athlete/laesninger.js kalder claim-rpc'en gennem vagten guardTrainingClient; hvis visningens session udloeber mellem kontrollen og kaldet (log ud og ind igen), kaster vagten, og fetchAthlete havde ingen catch, saa blev det en ufanget rejection.

Fund: kastet i coachSelfTraining.mjs:77 (deny, rpc), kaldt fra laesninger.js withRetry, opad fetchAthlete, kaldt fra AthleteView uden catch (AthleteView er laast og er ikke aendret).

Rettelse: catch i fetchAthlete. Er sessionen ikke laengere aktuel, stopper den gamle visning stille (den nye henter selv frisk). Ellers logFrontendError og setLoadError(true) i stedet for ufanget fejl.

Bevis: src/athlete/loginAndetLogin4103.test.mjs (roed uden rettelsen, groen med). e2e ny-atlet-ikke-koblet-4027 med unhandledrejection-lytter: foer rettelsen viste 1 af 2 koersler fejlen, efter rettelsen 0 af 4.
