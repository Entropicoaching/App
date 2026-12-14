// Ordre 4171: 14 dages grænsen i analysens parathedskort regnes på telefonens dag, ikke UTC.
// Tiden sættes til 14. dec. 2026 kl. 00:30 dansk tid og til en dag langt fremme.
import test from 'node:test'
import assert from 'node:assert/strict'
import { install } from './analyseConclusionLoader.mjs'
import { mount, text } from './analyseTestDom.mjs'
install()
const { default: AnalyseTab, lokalDag } = await import('./AnalyseTab.jsx')

// 23:30 UTC er 00:30 dansk tid næste dag (vintertid).
const TIDER = ['2026-12-13T23:30:00Z', '2038-02-28T23:30:00Z']
const props = { a: { id: 'demo', name: 'Demo' }, selectedAthlete: { id: 'demo', name: 'Demo' }, athleteLogs: [], athletePRHistory: [], athleteWeightLogs: [], exerciseLibrary: [], videoAnalyses: [], videoBaselines: [], weeks: [], videoLiftFilter: 'all' }

function vedTid(iso, fn) {
  const Rigtig = Date, nu = Rigtig.parse(iso)
  globalThis.Date = class extends Rigtig { constructor(...a) { a.length ? super(...a) : super(nu) } static now() { return nu } }
  try { return fn() } finally { globalThis.Date = Rigtig }
}

test('14 dages gennemsnittet tager 14 lokale dage med efter midnat dansk tid, også langt fremme', () => {
  process.env.TZ = 'Europe/Copenhagen'
  for (const iso of TIDER) {
    vedTid(iso, () => {
      const idag = lokalDag()
      const lokal = n => lokalDag(new Date(Date.parse(iso) - n * 86400000))
      // Dag 14 tilbage på telefonen er med; dagen før den er ikke.
      const readiness = [
        { logged_date: idag, readiness_score: 70, sleep_hours: 8 },
        { logged_date: lokal(14), readiness_score: 70, sleep_hours: 8 },
        { logged_date: lokal(15), readiness_score: 70, sleep_hours: 2 },
      ]
      globalThis.window = { location: { search: '' } }
      const tekst = text(mount(AnalyseTab, { ...props, athleteReadiness: readiness }).render())
      assert.match(tekst, /Gns\. søvn \(2 uger\)\s*8t/, iso)
    })
  }
})
