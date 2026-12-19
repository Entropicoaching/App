import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import Entropi2Kost from '../../Entropi2Kost.mjs'
import { fixture, athleteId, date } from './daySession.fixture.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { INGEN_PLAN_TEKST, INGEN_PLAN_KORT } from './KostIDag.mjs'

// 3003 (kopi af mount fra 1916-prøven): en sendt uge, der starter i morgen eller senere (højst 13 dage), står som én linje
// i "Kost i dag"; "Se planen" åbner laget på datoen og tæller som set. Syntetisk atlet, ingen database.
const SEEN = 'kostplan_v1_seen'
const plus = n => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const failing = () => { const q = { lte: () => q, gte: () => q, eq: () => q, limit: () => q,
  then: (resolve, reject) => Promise.resolve({ data: null, error: { code: 'synthetic-read-error' } }).then(resolve, reject) }; return q }

async function mount(t, { planFrom = plus(1), approve = true, readError = false, todayPlan = false, pakke = false, hang = false } = {}) {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(date + 'T12:00:00+01:00') })
  const f = fixture()
  if (approve) {
    f.approve()
    f.plan.data.kostplan_v1_plans[0].valid_from = planFrom
    f.plan.data.kostplan_v1_versions[0].effective_from = planFrom
    // Uden todayPlan er kun den kommende uge sendt; i dag har ingen planmåltider.
    if (todayPlan) {
      const p = f.plan.data.kostplan_v1_plans[0], v = f.plan.data.kostplan_v1_versions[0], a = f.plan.data.kostplan_v1_approvals[0]
      const id = n => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`
      f.plan.data.kostplan_v1_plans.push({ ...p, id: id(11), valid_from: date })
      f.plan.data.kostplan_v1_versions.push({ ...v, id: id(12), plan_id: id(11), effective_from: date })
      f.plan.data.kostplan_v1_approvals.push({ ...a, plan_id: id(11), version_id: id(12) })
    }
  }
  const seen = [], upserts = [], reads = []
  const client = { from(table) {
    if (table === SEEN) return { async upsert(rows, options) {
      upserts.push({ rows, options })
      for (const row of rows) if (!seen.some(r => r.athlete_id === row.athlete_id && r.version_id === row.version_id)) seen.push(row)
      return { data: null, error: null }
    } }
    if (hang && table === 'kostplan_v1_plans') return new Proxy({}, { get: (_, k) => k === 'then' ? () => new Promise(() => {}) : () => new Proxy({}, { get: (_, k2) => k2 === 'then' ? () => new Promise(() => {}) : function self() { return this } }) })
    if (pakke && (table === 'weeks' || table === 'exercise_logs')) { const e = new Proxy(function () {}, { get: (_, k) => k === 'then' ? (a, b) => Promise.resolve({ data: [], error: null }).then(a, b) : () => e }); return e }
    const q = f.client.from(table)
    // Kun 1916's læsning bruger gte på plantabellen (planAdapter bruger lte); den syntetiske tabel kender ikke gte.
    if (!q.gte) q.gte = (key, value) => { reads.push([table, key, value]); return readError && table === 'kostplan_v1_plans' ? failing() : q }
    return q
  } }
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: f.storage })
  const warnings = [], original = console.error
  console.error = (...args) => warnings.push(args.map(String).join(' '))
  t.after(async () => {
    try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) } finally { console.error = original; dom.restore() }
  })
  const props = () => ({ enabled: true, athlete: { id: athleteId, kcal_target: 2600, protein_target: 160, ...(pakke ? { kostPakke: true } : {}) }, date, client, foods: [],
    weightLogs: [], weightInput: '', onWeightInput() {}, async logWeight() {}, currentDay: () => date })
  const render = () => act(async () => { root.render(h(StrictMode, null, h(Entropi2Kost, props()))); for (let i = 0; i < 12; i++) await tick() })
  await render()
  const card = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Kost i dag')
  const line = () => all(dom.host, '[data-kost-ny-plan]')[0]
  const ingen = () => all(dom.host, '[data-kost-ingen-plan]')
  const layer = () => all(dom.host, '[data-kost-detaljer]')[0]
  const select = () => all(dom.host, 'select').find(n => n.getAttribute('aria-label') === 'Vælg plandato')
  const press = async node => { assert.ok(node); await act(async () => { await propsOf(node).onClick(); for (let i = 0; i < 12; i++) await tick() }) }
  const choose = async value => { await act(async () => { propsOf(select()).onChange({ currentTarget: { value } }); for (let i = 0; i < 12; i++) await tick() }) }
  return { ...dom, f, ingen, seen, upserts, reads, render, card, line, layer, select, press, choose }
}


const TEKST = 'Ingen kostplan fra din coach i dag. Du kan stadig logge mad og vand.'

test('ingen plan i dag: én rolig linje lige under tallene, og teksten er den aftalte', async t => {
  const r = await mount(t, { planFrom: plus(2) })
  assert.equal(INGEN_PLAN_TEKST, TEKST)
  assert.equal(r.ingen().length, 1)
  // 4418: i I dag (med Ugen bag en knap) står én kort linje lige under overskriften og over dagstallet; loggen er bag én knap.
  assert.equal(r.ingen()[0].textContent, INGEN_PLAN_KORT)
  assert.ok(r.card().contains(r.ingen()[0]))
  const afsnit = all(r.card(), 'p')
  assert.equal(afsnit.indexOf(r.ingen()[0]), afsnit.findIndex(n => n.getAttribute('data-kost-i-dag-tal') === '') - 1)
})

test('ingen plan overhovedet: linjen står også', async t => {
  const r = await mount(t, { approve: false })
  assert.equal(r.ingen().length, 1)
})

test('plan i dag: ingen linje', async t => {
  const r = await mount(t, { planFrom: plus(2), todayPlan: true })
  assert.equal(r.ingen().length, 0)
})

test('planen hentes: ingen linje', async t => {
  const r = await mount(t, { planFrom: plus(2), hang: true })
  assert.equal(r.ingen().length, 0)
})

test('nyUge-linjen står: ingen ingen-plan-linje', async t => {
  const r = await mount(t, { approve: false, pakke: true })
  assert.equal(all(r.host, '[data-ny-kostuge]').length, 1)
  assert.equal(r.ingen().length, 0)
})
