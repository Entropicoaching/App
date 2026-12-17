// ORDRE 2566r3 — de første datakald starter før skærmens chunk er afviklet.
// Målt i 2566r: skærm-chunken er hentet efter ca. 2,2 s, men coachens første
// datakald (øvelsesbibliotek, sidste backup, atletlisten) starter først
// ca. 0,8 s senere, når Dashboard-modulet og de små delte filer er kørt.
// Det inline script i index.html (se vite.config.js, samme kildekode ord for
// ord) kender allerede rollen fra roleCache og sender de samme GET-kald med
// det samme; supabase.js' fetch overtager svaret, når skærmen beder om
// præcis samme adresse med præcis samme token. Ingen nye kald, kun tidligere
// start. Svaret bruges højst én gang og højst TIDLIG_MAX_ALDER_MS gammelt;
// alt andet (andet token, fejl, for gammelt) giver et helt almindeligt kald.
import { findAuthTokenKey } from './roleCache.js'

export const TIDLIG_MAX_ALDER_MS = 20000

// Samme adresser som supabase.from(...)-kaldene i src/dashboard/laesninger.js og
// src/athlete/laesninger.js
// (afvises af tidligStart.test.js, hvis postgrest-js laver dem anderledes).
export function tidligeKaldForRolle(rolle, brugerId) {
  if (rolle === 'coach' && brugerId) {
    return [
      '/rest/v1/exercise_library?select=*&order=category.asc%2Cname.asc',
      '/rest/v1/profiles?select=last_backup_at&id=eq.' + encodeURIComponent(brugerId),
      '/rest/v1/athletes?select=*&order=name.asc',
    ]
  }
  // Atletens første kald (athlete/laesninger.js); resten af skærmen venter på atlet-id'et herfra.
  if (rolle === 'athlete' && brugerId) {
    return ['/rest/v1/athletes?select=*&user_id=eq.' + encodeURIComponent(brugerId)]
  }
  return []
}

export function tidligNoegle(url, autorisation) {
  return autorisation + ' ' + url
}

// Brugerens id og token fra auth-js' egen lagring (samme nøgle som roleCache).
export function laesSessionFraLager(storage, nuSek) {
  try {
    const noegle = findAuthTokenKey(storage)
    if (!noegle) return null
    const raw = JSON.parse(storage.getItem(noegle))
    if (!raw || !raw.access_token || !raw.user || !raw.user.id) return null
    // Et token der snart udløber bliver fornyet af auth-js, og så passer nøglen alligevel ikke.
    if (raw.expires_at && raw.expires_at < nuSek + 60) return null
    return { brugerId: raw.user.id, token: raw.access_token }
  } catch {
    return null
  }
}

export function startTidligeKald(win, hent, supabaseUrl, supabaseNoegle, rolle, nu) {
  if (!supabaseUrl || !supabaseNoegle) return
  const session = laesSessionFraLager(win.localStorage, nu / 1000)
  if (!session) return
  const adresser = tidligeKaldForRolle(rolle, session.brugerId)
  if (adresser.length === 0) return
  const lager = win.__tidlig || (win.__tidlig = {})
  const autorisation = 'Bearer ' + session.token
  for (let i = 0; i < adresser.length; i++) {
    const url = supabaseUrl + adresser[i]
    const svar = hent(url, {
      headers: { apikey: supabaseNoegle, Authorization: autorisation, 'Accept-Profile': 'public' },
    }).then((r) => (r.ok ? r : null), () => null)
    lager[tidligNoegle(url, autorisation)] = { start: nu, svar }
  }
}

// Kaldes af supabase.js før et GET-kald: giver løftet om det tidlige svar (eller null).
// ORDRE 4398 (Marc 17. dec.: "appen er nogle gange lang tid om at loade"): App.jsx slår rollen op (profiles.role), før
// skærmen vises, og coachens atletlæsning henter coachens mobilitetsvalg (coachMobility.mjs), før kalender og
// atletrækker læses. Begge kald lå efter hovedbundtet og kostede hver en rundtur på langsomt net. De sendes nu også fra
// index.html med samme token og samme adresse, og skærmen overtager svaret én gang via tagTidligtSvar (samme regler som ovenfor).
// Kun for coachen: for atleten optog et ekstra tidligt kald en af browserens forbindelser, og Hjem blev målt ca. 0,1 s
// langsommere. Listen ovenfor (tidligeKaldForRolle) er uændret.
export function tidligeEkstraAdresser(rolle, brugerId) {
  if (!brugerId || rolle !== 'coach') return []
  return ['/rest/v1/profiles?select=role&id=eq.' + encodeURIComponent(brugerId), '/rest/v1/coach_mobility_choices_v1?select=athlete_id%2Cchoices']
}

export function startTidligeEkstraKald(win, hent, supabaseUrl, supabaseNoegle, rolle, nu) {
  if (!supabaseUrl || !supabaseNoegle) return
  const session = laesSessionFraLager(win.localStorage, nu / 1000)
  if (!session) return
  const adresser = tidligeEkstraAdresser(rolle, session.brugerId)
  const lager = win.__tidlig || (win.__tidlig = {})
  const autorisation = 'Bearer ' + session.token
  for (let i = 0; i < adresser.length; i++) {
    const url = supabaseUrl + adresser[i]
    const svar = hent(url, {
      headers: { apikey: supabaseNoegle, Authorization: autorisation, 'Accept-Profile': 'public' },
    }).then((r) => (r.ok ? r : null), () => null)
    lager[tidligNoegle(url, autorisation)] = { start: nu, svar }
  }
}

// ORDRE 4401 (Marc 17. dec.: "appen er nogle gange lang tid om at loade"): atletens Hjem vises først, når App.jsx har
// slået rollen op (profiles.role) og athlete/laesninger.js har læst coachens mobilitetsvalg og kostpakken
// (kostplan_v1_plans) for atlet-id'et; programmet (weeks med pas og øvelser) skal også være læst. Alle fire lå efter
// hovedbundtet og kostede to rundture på langsomt net. Rolleopslaget sendes nu med det samme, og så snart det tidlige
// atletkald har svaret, sendes de tre andre med atlet-id'et. Samme token og samme adresser; skærmen overtager hvert
// svar én gang via tagTidligtSvar. Kun præcis én atletrække giver kald.
export const TIDLIG_KOSTPAKKE_DAGE = 42
export function tidligeAtletAdresser(atletId, nu) {
  const id = encodeURIComponent(atletId)
  const kostFra = new Date(nu - TIDLIG_KOSTPAKKE_DAGE * 86400000).toISOString().slice(0, 10)
  return [
    '/rest/v1/weeks?select=*%2Csessions%28*%2Cexercises%28*%29%29&athlete_id=eq.' + id + '&order=week_number.asc',
    '/rest/v1/coach_mobility_choices_v1?select=athlete_id%2Cchoices&athlete_id=eq.' + id,
    '/rest/v1/kostplan_v1_plans?select=id&athlete_id=eq.' + id + '&status=eq.godkendt&valid_from=gte.' + kostFra + '&limit=1',
  ]
}

export function startTidligAtletKaede(win, hent, supabaseUrl, supabaseNoegle, rolle, nu) {
  if (rolle !== 'athlete' || !supabaseUrl || !supabaseNoegle) return
  const session = laesSessionFraLager(win.localStorage, nu / 1000)
  const lager = win.__tidlig
  if (!session || !lager) return
  const autorisation = 'Bearer ' + session.token
  const atletPost = lager[tidligNoegle(supabaseUrl + tidligeKaldForRolle('athlete', session.brugerId)[0], autorisation)]
  if (!atletPost) return
  const send = (adresse) => {
    const url = supabaseUrl + adresse
    const svar = hent(url, {
      headers: { apikey: supabaseNoegle, Authorization: autorisation, 'Accept-Profile': 'public' },
    }).then((r) => (r.ok ? r : null), () => null)
    lager[tidligNoegle(url, autorisation)] = { start: nu, svar }
  }
  send('/rest/v1/profiles?select=role&id=eq.' + encodeURIComponent(session.brugerId))
  atletPost.svar.then((r) => (r ? r.clone().json() : null)).then((raekker) => {
    if (!Array.isArray(raekker) || raekker.length !== 1 || !raekker[0] || !raekker[0].id) return
    const adresser = tidligeAtletAdresser(raekker[0].id, nu)
    for (let i = 0; i < adresser.length; i++) send(adresser[i])
  }).catch(() => {})
}

export function tagTidligtSvar(win, url, autorisation, nu) {
  const lager = win && win.__tidlig
  if (!lager) return null
  const noegle = tidligNoegle(url, autorisation)
  const post = lager[noegle]
  if (!post) return null
  delete lager[noegle]
  if (nu - post.start > TIDLIG_MAX_ALDER_MS) return null
  return post.svar
}
