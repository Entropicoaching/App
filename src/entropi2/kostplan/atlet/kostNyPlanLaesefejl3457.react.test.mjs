// Ordre 3457: en forbigående læsefejl må ikke huskes som "ingen ny kostplan", så længe Kost er åben. Syntetisk atlet, ingen database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const plus = n => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const failing = () => { const q = { lte: () => q, gte: () => q, eq: () => q, limit: () => q,
  then: (resolve, reject) => Promise.resolve({ data: null, error: { code: 'synthetic-read-error' } }).then(resolve, reject) }; return q }

test('3457: første læsning af næste uge fejler; når Kost i dag vises igen, læses igen, og linjen kommer', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') })
  const f = fixture()
  f.approve()
  f.plan.data.kostplan_v1_plans[0].valid_from = plus(1)
  f.plan.data.kostplan_v1_versions[0].effective_from = plus(1)
  let fejl = 1
  const reads = []
  const client = { from(table) {
    if (table === 'kostplan_v1_seen') return { async upsert() { return { data: null, error: null } } }
    const q = f.client.from(table)
    if (!q.gte) q.gte = () => { reads.push(table); return table === 'kostplan_v1_plans' && fejl-- > 0 ? failing() : q }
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
  const line = () => all(dom.host, '[data-kost-ny-plan]')[0]
  const select = () => all(dom.host, 'select').find(n => n.getAttribute('aria-label') === 'Vælg plandato')
  const choose = async value => { await act(async () => { propsOf(select()).onChange({ currentTarget: { value } }); for (let i = 0; i < 12; i++) await tick() }) }
  assert.equal(line(), undefined)
  assert.equal(reads.length, 1)
  // Atleten ser en anden dag i "Vælg plandato" og går tilbage til i dag.
  await choose(plus(2))
  await choose(date)
  assert.ok(reads.length > 1, 'læsefejlen må ikke huskes')
  assert.ok(line())
  assert.equal(line().getAttribute('data-kost-ny-plan'), plus(1))
})
