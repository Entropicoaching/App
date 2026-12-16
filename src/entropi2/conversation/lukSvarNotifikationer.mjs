// Ordre 4242: når atleten åbner Beskeder, lukkes de viste "Coachen har svaret"-notifikationer (tag coach-svar fra u8-push),
// så telefonen ikke bliver ved at vise noget, der allerede er læst.
// Ordre 4250: atletens ikontal er de ulæste coachsvar (samme tal som Hjem). Hjem sætter det; Beskeder åben rydder det.
// Coachen i egen træning eller forhåndsvisning rører aldrig ikonet her; det hører til coachens indbakke (CoachPushRyd).
// Venter højst 4 sekunder på service workeren (som coachens CoachPushRyd); uden service worker gøres intet.
import { rydIkontal, saetIkontal } from '../u8/ikontal.mjs'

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

let coachVisning = false
export function atletIkontal({ tal, coach = false, navigator: nav } = {}) {
  coachVisning = coach === true
  if (coachVisning || !Number.isInteger(tal)) return Promise.resolve('ingen')
  return saetIkontal(tal, nav)
}

export function lukSvarNotifikationerIBrowseren(env = typeof navigator === 'undefined' ? {} : { navigator }) {
  const ikon = coachVisning ? Promise.resolve('ingen') : rydIkontal(env?.navigator)
  return Promise.all([registrationOf(env).then(lukSvarNotifikationer, () => 0), ikon]).then(([lukket]) => lukket)
}
