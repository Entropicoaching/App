// Ordre 4262 (Marc 15. dec.: "irritere mig når jeg kan se tallet"): log ud tømmer det, den loggede ud, har liggende på telefonen:
// tallet på appens ikon og de viste notifikationer (coachens coach-nyt og atletens coach-svar). Så ses ingen gammel prik eller
// notifikation, når en anden logger ind. Venter højst 2 sekunder på service workeren; uden den ryddes kun ikonet. Fejler aldrig.
import { rydIkontal } from './ikontal.mjs'

export const LOG_UD_TAGS = ['coach-nyt', 'coach-svar']

export async function rydVedLogUd(env = typeof navigator === 'undefined' ? {} : { navigator }) {
  const nav = env?.navigator
  let lukket = 0
  try {
    const ready = env?.registration ? Promise.resolve(env.registration) : nav?.serviceWorker?.ready
    let timer
    const registration = ready ? await Promise.race([ready, new Promise(resolve => { timer = setTimeout(() => resolve(null), 2000) })]).finally(() => clearTimeout(timer)) : null
    if (typeof registration?.getNotifications === 'function') {
      for (const tag of LOG_UD_TAGS) {
        for (const n of await registration.getNotifications({ tag })) { try { n.close(); lukket++ } catch { /* allerede lukket */ } }
      }
    }
  } catch { /* ingen service worker eller notifikationer */ }
  await rydIkontal(nav)
  return lukket
}
