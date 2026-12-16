// Ordre 4242 (Marc 15. dec.: "kan ikke fjerne dem ... det irritere mig når jeg kan se tallet i appen"): menuens tal på
// Coach Briefing talte Dashboards kø (alle videokladder, også coachens egne, og uden Fjern), så tallet stod, mens
// indbakken sagde "Intet venter". Nu er tallet indbakkens egne åbne opgaver ("N opgaver i alt"), som forsiden regner
// efter Fjern, Læst og svar. Forsiden udgiver tallet; menuen og appens ikon viser det. Før forsiden har regnet, vises det gamle tal.
import { useEffect, useState } from 'react'
import { rydIkontal } from '../u8/ikontal.mjs'

export const INDBAKKE_TAL_EVENT = 'entropi2:coach-indbakketal'
let senest = null
const lyttere = new Set()

export const senesteIndbakkeTal = () => senest
// Ordre 4247: ved log ud og skift af coach tømmes tallet, og menuen får det at vide, så den forrige coachs tal ikke står tilbage.
// Ordre 4250: appens ikon ryddes samtidig, så ikonet aldrig viser et tal, menuen ikke viser.
export function nulstilIndbakkeTal(nav) {
  const havdeTal = senest !== null
  senest = null
  if (!havdeTal) return
  rydIkontal(nav)
  for (const lyt of [...lyttere]) { try { lyt(null) } catch { /* en lytter må ikke stoppe de andre */ } }
}

export function udgivIndbakkeTal(tal, target = globalThis.window) {
  if (!Number.isInteger(tal) || tal < 0 || tal === senest) return false
  senest = tal
  for (const lyt of [...lyttere]) { try { lyt(tal) } catch { /* en lytter må ikke stoppe de andre */ } }
  try { target?.dispatchEvent?.(new CustomEvent(INDBAKKE_TAL_EVENT, { detail: tal })) } catch { /* intet vindue */ }
  return true
}

// Menuens tal: forsidens udgivne tal, når det findes; ellers det tal, menuen fik før (uændret uden Entropi 2).
export function useIndbakkeTal(fallback) {
  const [tal, setTal] = useState(senest)
  useEffect(() => {
    lyttere.add(setTal)
    setTal(senest)
    return () => { lyttere.delete(setTal) }
  }, [])
  return Number.isInteger(tal) ? tal : fallback
}

// Kaldes som element fra CoachView (der ikke selv har hooks): udgiver tallet efter gengivelsen, kun når data er læst.
export function IndbakkeTalUdgiver({ tal, klar }) {
  useEffect(() => { if (klar) udgivIndbakkeTal(tal) }, [tal, klar])
  return null
}
