// Ordre 4242: når atleten åbner Beskeder, lukkes de viste "Coachen har svaret"-notifikationer (tag coach-svar fra u8-push),
// så telefonen ikke bliver ved at vise noget, der allerede er læst. Atletens push sætter intet tal på ikonet; ikonets tal
// hører til coachens push og ryddes på coachens forside (CoachPushRyd), så det røres ikke her.
// Venter højst 4 sekunder på service workeren (som coachens CoachPushRyd); uden service worker gøres intet.
const registrationOf = env => {
  if (env?.registration) return Promise.resolve(env.registration)
  const ready = env?.navigator?.serviceWorker?.ready
  if (!ready) return Promise.resolve(null)
  let timer
  return Promise.race([ready, new Promise(resolve => { timer = setTimeout(() => resolve(null), 4000) })]).finally(() => clearTimeout(timer))
}

export const ATLET_SVAR_TAG = 'coach-svar'

export async function lukSvarNotifikationer(registration) {
  let lukket = 0
  try {
    const liste = typeof registration?.getNotifications === 'function' ? await registration.getNotifications({ tag: ATLET_SVAR_TAG }) : []
    for (const n of liste) { try { n.close(); lukket++ } catch { /* allerede lukket */ } }
  } catch { /* ingen service worker */ }
  return lukket
}

export function lukSvarNotifikationerIBrowseren(env = typeof navigator === 'undefined' ? {} : { navigator }) {
  return registrationOf(env).then(lukSvarNotifikationer, () => 0)
}
