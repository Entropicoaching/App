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

// Ordre 3842: athletes læses med kolonnelisten uden notes (src/atletKolonner.mjs, ATHLETE_COLUMNS),
// sådan som postgrest-js skriver den i adressen. tidligStart.test.js holder de to ens.
export const ATLET_SELECT = 'id%2Ccoach_id%2Cname%2Cemail%2Cage%2Csex%2Cweight_class%2Cbodyweight%2Cheight%2Cactivity%2Cgoal%2Cstatus%2Csquat%2Cbench%2Cdeadlift%2Ckcal_target%2Cprotein_target%2Ccreated_at%2Ctraining_squat%2Ctraining_bench%2Ctraining_deadlift%2Cuser_id%2Ccompetition_date%2Chidden%2Cvacation_until%2Csnooze_until%2Conboarding_completed_at%2Cenkel_visning'

// Samme adresser som supabase.from(...)-kaldene i src/dashboard/laesninger.js og
// src/athlete/laesninger.js
// (afvises af tidligStart.test.js, hvis postgrest-js laver dem anderledes).
export function tidligeKaldForRolle(rolle, brugerId) {
  if (rolle === 'coach' && brugerId) {
    return [
      '/rest/v1/exercise_library?select=*&order=category.asc%2Cname.asc',
      '/rest/v1/profiles?select=last_backup_at&id=eq.' + encodeURIComponent(brugerId),
      '/rest/v1/athletes?select=' + ATLET_SELECT + '&order=name.asc',
    ]
  }
  // Atletens første kald (athlete/laesninger.js); resten af skærmen venter på atlet-id'et herfra.
  if (rolle === 'athlete' && brugerId) {
    return ['/rest/v1/athletes?select=' + ATLET_SELECT + '&user_id=eq.' + encodeURIComponent(brugerId)]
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
