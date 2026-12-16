// Ordre 4190: det lille, der skal ligge i coachens chunk: læsningen af kontakten, tilstanden og rydningen af tælleren.
// Selve kortet (CoachPushKort.mjs) hentes lazy, når folden Indstillinger åbnes; den er lukket som standard.
import { useEffect, useRef, useState } from 'react'
import { laesCoachPush, rydCoachPush } from './coachPushData.mjs'

export function browserEnv() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return {}
  return { navigator, notification: typeof Notification === 'undefined' ? null : Notification,
    hasPushManager: typeof window.PushManager !== 'undefined',
    standalone: window.matchMedia?.('(display-mode: standalone)')?.matches === true }
}
const within = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(null), ms))])
export const registrationOf = env => env?.registration ? Promise.resolve(env.registration) : within(env?.navigator?.serviceWorker?.ready ?? Promise.resolve(null), 4000)

// Én læsning pr. coach og klient. Værten (CoachScreen) holder den, så forsiden og indbakken deler svaret.
export function useCoachPush({ client, coachId, enabled = true } = {}) {
  const [setup, setSetup] = useState({ status: 'loading' })
  useEffect(() => {
    if (!enabled || !client || !coachId) return undefined
    let active = true
    laesCoachPush({ client, coachId }).then(result => { if (active) setSetup(result) }, () => { if (active) setSetup({ status: 'error' }) })
    return () => { active = false }
  }, [client, coachId, enabled])
  return { setup, setSetup }
}

// Kortets tilstand: 'missing', 'error', 'loading', 'off' eller 'on'. Kontakten er fælles for alle enheder; enheden vises for sig.
export function coachPushTilstand(setup) {
  if (!setup || setup.status === 'loading') return 'loading'
  if (setup.status !== 'ready') return setup.status
  return setup.valg?.aktiv === true ? 'on' : 'off'
}

// Fjern og Læst fjerner også push-tælleren: når antallet af åbne opgaver falder, lukkes coachens notifikation,
// og appens ikon-tal følger med. Kun når kontakten er til; ellers gøres intet (ingen tal på ikonet uden push).
// Ordre 4242: ikonets tal følger indbakkens tal hver gang det skifter (også op), så det aldrig står højere end det, coachen
// kan se og fjerne. Er kontakten fra, lukkes gamle coach-notifikationer og ikonets tal ryddes én gang; der sættes intet tal.
export function CoachPushRyd({ setup, aabne, env: given }) {
  const env = useRef(null)
  env.current ??= given ?? browserEnv()
  const tilstand = coachPushTilstand(setup)
  const paa = tilstand === 'on'
  // Ordre 4250: kunne kontakten ikke læses ('error', 'missing'), regnes den som fra, så et gammelt tal på ikonet stadig ryddes.
  const klar = tilstand !== 'loading'
  const sidst = useRef(null)
  useEffect(() => {
    if (!klar || !Number.isInteger(aabne)) return undefined
    const tal = paa ? aabne : 0
    if (sidst.current === tal) return undefined
    // Ordre 4247: luk kun, når tallet falder, ikke når det stiger. Ordre 4262: første åbning lukker kun ved 0 (intet venter), ikke
    // når der stadig er åbne opgaver, så en notifikation Marc endnu ikke har set ikke forsvinder.
    const luk = sidst.current === null ? tal === 0 : tal < sidst.current
    sidst.current = tal
    let active = true
    registrationOf(env.current).then(registration => { if (active) return rydCoachPush({ registration, navigator: env.current.navigator, aabne: tal, luk }) }, () => {})
    return () => { active = false }
  }, [klar, paa, aabne])
  return null
}
