// Ordre 3983: kostvanekortet viser planens 7 dage, når en sendt plan starter i morgen. Værdien kommer fra Kost i dags egen læsning. Syntetisk atlet, fast dato.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const plus = n => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)

async function visKostvane(t, { kommende }) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') })
  const f = fixture()
  if (kommende !== null) f.approve()
  if (kommende) {
    f.plan.data.kostplan_v1_plans[0].valid_from = plus(1)
    f.plan.data.kostplan_v1_versions[0].effective_from = plus(1)
  }
  const reads = []
  const client = { from(table) {
    if (table === 'kostplan_v1_seen') return { async upsert() { return { data: null, error: null } } }
    const q = f.client.from(table)
    if (!q.gte) q.gte = () => { reads.push(table); return q }
    return q
  } }
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  const original = console.error
  console.error = () => {}
  t.after(async () => {
    try { await act(async () => { root.unmount(); await tick() }) } finally { console.error = original; dom.restore() }
  })
  const props = { enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160 }, date, client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date }
  await act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props))); for (let i = 0; i < 12; i++) await tick() })
  const kort = all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Dagens kostvane')
  return { tekst: kort?.textContent ?? '', linje: all(dom.host, '[data-kost-ny-plan]')[0], reads }
}

test('3983: plan der starter i morgen giver 0 af 7 kostdage i kostvanekortet og kun én læsning af næste plan', async t => {
  const r = await visKostvane(t, { kommende: true })
  assert.ok(r.linje, 'Kost i dag har læst den kommende plan')
  assert.equal(r.linje.getAttribute('data-kost-ny-plan'), plus(1))
  assert.match(r.tekst, /0 af 7 kostdage i denne uge/)
  // 4001: fixturens dag er en torsdag, så 7 dage kan ikke nås i denne uge; så siges det i stedet for "7 dage mere".
  assert.match(r.tekst, /Ugen slutter søndag, og målet starter forfra mandag/)
  assert.doesNotMatch(r.tekst, /af 4 kostdage/)
  assert.equal(r.reads.filter(table => table === 'kostplan_v1_plans').length, 1, 'ingen ekstra læsning af næste plan')
})

test('3983: uden plan er kostvanekortet uændret 0 af 4', async t => {
  const r = await visKostvane(t, { kommende: null })
  assert.equal(r.linje, undefined)
  assert.match(r.tekst, /0 af 4 kostdage i denne uge/)
})
