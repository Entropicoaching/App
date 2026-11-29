import LazyBoundary from './LazyBoundary.jsx'

// ORDRE 2566r: en visning, der først bruges, når coachen åbner en fane eller en dialog, hentes som egen chunk
// i stedet for i skærmens første chunk. Samme LazyBoundary som de øvrige lazy-faner (egen fejlgrænse og "Prøv igen").
// Brugsstedet er uændret: `const Fane = lazyDel(() => import('./Fane.jsx'), 'Fane')` og `<Fane {...props} />`.
// Når siden er faldet til ro, hentes chunken i baggrunden, så første åbning ikke venter på nettet.
// ORDRE 2566r2: først 5 s efter load. Ellers konkurrerer ca. 25 forhentede filer med de første datakald (HTTP/1.1,
// mange små filer), og forsiden bliver målt langsommere i stedet for hurtigere.
const FORHENT_VENT_MS = 5000
export function lazyDel(factory, label, { forhent = true } = {}) {
  if (forhent && typeof window !== 'undefined') {
    const hent = () => { factory().catch(() => {}) }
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
    return <LazyBoundary factory={factory} label={label} componentProps={props} />
  }
}
