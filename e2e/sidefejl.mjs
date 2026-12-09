// ORDRE 3618: faelles hjaelper, saa en sidefejl (pageerror) eller en uventet console.error faar en e2e-koersel til at fejle.
// Brug: const sf = overvaag(page, 'atlet'); ...; const brud = sf.fund() (liste med tekster, tom = ok).
// Kendte, harmloese linjer staar paa TILLADT med navn og begrundelse; alt andet tæller som fejl.
export const TILLADT = [
  { navn: 'ressource-404', moenster: /^Failed to load resource: the server responded with a status of 404/, hvorfor: 'mocken har ingen favicon eller ikke-seedede filer' },
  { navn: 'notifikation-tilladelse', moenster: /Notification\.permission|notifications? (is|are) not supported/i, hvorfor: 'headless browser uden push' },
]

export function overvaag(page, label = 'side', { tilladt = TILLADT, ekstra = [] } = {}) {
  const alle = []
  const ok = tekst => [...tilladt, ...ekstra].some(t => t.moenster.test(tekst))
  page.on('pageerror', e => alle.push({ art: 'pageerror', tekst: e && e.message ? e.message : String(e) }))
  page.on('console', m => { if (m.type() === 'error') alle.push({ art: 'console.error', tekst: m.text() }) })
  return {
    alle,
    fund: () => alle.filter(x => !ok(x.tekst)).map(x => `${label} ${x.art}: ${x.tekst.split('\n')[0].slice(0, 200)}`),
    tilladte: () => alle.filter(x => ok(x.tekst)).length,
  }
}
