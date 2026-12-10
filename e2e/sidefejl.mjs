// ORDRE 3618: faelles hjaelper, saa en sidefejl (pageerror) eller en uventet console.error faar en e2e-koersel til at fejle.
// Brug: const sf = overvaag(page, 'atlet'); ...; const brud = sf.fund() (liste med tekster, tom = ok).
// Kendte, harmloese linjer staar paa TILLADT med navn, URL-moenster og begrundelse; alt andet (ogsaa andre 404'er) tæller som fejl.
// SIDEFEJL_LOG=1 skriver alle fangede linjer med URL, saa en ny tilladelse kan begrundes.
export const TILLADT = [
  { navn: 'push-funktion-404', moenster: /^Failed to load resource: the server responded with a status of 404/, url: /^http:\/\/127\.0\.0\.1:\d+\/functions\/v1\/u8-push$/, hvorfor: 'mocken har ingen edge-funktion u8-push; appen proever at registrere push' },
]

export function overvaag(page, label = 'side', { tilladt = TILLADT, ekstra = [] } = {}) {
  const alle = []
  const ok = x => [...tilladt, ...ekstra].some(t => t.moenster.test(x.tekst) && (!t.url || t.url.test(x.url || '')))
  page.on('pageerror', e => alle.push({ art: 'pageerror', tekst: e && e.message ? e.message : String(e) }))
  page.on('console', m => { if (m.type() === 'error') alle.push({ art: 'console.error', tekst: m.text(), url: (m.location() || {}).url || '' }) })
  const loglinjer = () => alle.map(x => `${ok(x) ? 'TILLADT' : 'FEJL'} ${x.art} ${x.url || ''} ${x.tekst.split('\n')[0].slice(0, 120)}`)
  return {
    alle,
    fund: () => { if (process.env.SIDEFEJL_LOG) for (const l of loglinjer()) console.log('sidefejl-log', label, l); return alle.filter(x => !ok(x)).map(x => `${label} ${x.art}: ${x.tekst.split('\n')[0].slice(0, 200)}`) },
    tilladte: () => alle.filter(ok).length,
  }
}
