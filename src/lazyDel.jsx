import { useState } from 'react'
import LazyBoundary from './LazyBoundary.jsx'

// ORDRE 2566r: en visning, der først bruges, når coachen åbner en fane eller en dialog, hentes som egen chunk
// i stedet for i skærmens første chunk. Samme LazyBoundary som de øvrige lazy-faner (egen fejlgrænse og "Prøv igen").
// Brugsstedet er uændret: `const Fane = lazyDel(() => import('./Fane.jsx'), 'Fane')` og `<Fane {...props} />`.
// Når siden er faldet til ro, hentes chunken i baggrunden, så første åbning ikke venter på nettet.
// ORDRE 2566r2: først 5 s efter load. Ellers konkurrerer ca. 25 forhentede filer med de første datakald (HTTP/1.1,
// mange små filer), og forsiden bliver målt langsommere i stedet for hurtigere.
const FORHENT_VENT_MS = 5000
// ORDRE 2600: coachens faner viser en rolig reserve, hvis chunken endnu ikke er hentet, når fanen åbnes
// (samme "Indlæser…" som coachens Analyse og Program). Uden reserve er alt som før.
// vedTryk: hent også ved første tryk efter load. Coachens faner ligger i atletens profil, og trykket på atletrækken
// kommer ofte før den ledige stund efter 5 s; uden det åbnede Log og Oversigt langsommere end før (målt i 2600).
const RESERVE_STIL = { padding: '1.5rem 0', color: '#7a7770', fontSize: '0.78rem' }
// ORDRE 2600: er modulet allerede hentet (forhentet eller åbnet før), vises fanen direkte. Ellers suspenderer lazy()
// ved hver montering, og React holder reserven i op til 300 ms, selv om koden ligger klar.
export function lazyDel(rigtigFactory, label, { forhent = true, reserve, vedTryk = false } = {}) {
  const loading = reserve ? <div role="status" style={RESERVE_STIL}>{reserve}</div> : undefined
  let modul = null
  const factory = () => rigtigFactory().then(m => { modul = m; return m })
  if (forhent && typeof window !== 'undefined') {
    let hentet = false
    const hent = () => { if (hentet) return; hentet = true; factory().catch(() => { hentet = false }) }
    if (vedTryk) window.addEventListener('pointerdown', hent, { once: true, capture: true, passive: true })
    const planlaeg = () => {
      setTimeout(() => {
        if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(hent, { timeout: 8000 })
        else hent()
      }, FORHENT_VENT_MS)
    }
    if (document.readyState === 'complete') planlaeg()
    else window.addEventListener('load', planlaeg, { once: true })
  }
  return function LazyDel(props) {
    // Valget træffes én gang pr. montering, så en fane aldrig skifter fra reserve-vejen til den direkte midt i brugen.
    const [Klar] = useState(() => modul?.default ?? null)
    if (Klar) return <Klar {...props} />
    return <LazyBoundary factory={factory} label={label} loading={loading} componentProps={props} />
  }
}
