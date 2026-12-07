import { calendarDay } from '../calendarDate.js'

// Ordre 3208 (F3181 F22): en PWA holdt aaben over midnat henter ellers aldrig
// historik, sidste logs, tonnage og rekorder igen. Ved visibilitychange til
// synlig, naar den danske kalenderdag er skiftet siden sidste hentning, kaldes
// hent() een gang. Ingen timer og intet kald hvert minut.
export function startHistorikDagsvagt({ doc = globalThis.document, nu = () => new Date(), aktiv = () => true, hent }) {
  if (!doc?.addEventListener || typeof hent !== 'function') return () => {}
  let sidsteDag = calendarDay(nu())
  const stop = () => doc.removeEventListener('visibilitychange', paaSkift)
  function paaSkift() {
    if (doc.visibilityState !== 'visible') return
    if (!aktiv()) { stop(); return }
    const dag = calendarDay(nu())
    if (!dag || !sidsteDag || dag === sidsteDag) return
    sidsteDag = dag
    hent()
  }
  doc.addEventListener('visibilitychange', paaSkift)
  return stop
}
