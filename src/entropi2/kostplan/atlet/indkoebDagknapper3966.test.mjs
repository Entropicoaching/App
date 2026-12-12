// Ordre 3966: dagknapperne i indkøb følger de valgte dage (planugens base), ikke en rullende uge fra i dag. Faste datoer, kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import ApprovedPlanShopping from './ApprovedPlanShopping.mjs'
import { shoppingFixture, today as start, athleteId, tableNames } from './approvedShopping.fixture.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'
import { danskDato } from './approvedShoppingModel.mjs'

const dag = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const uge = Array.from({ length: 7 }, (_, i) => dag(start, i))
const sendt = () => {
  const f = shoppingFixture()
  f.data[tableNames[1]][0].effective_from = start
  uge.slice(1).forEach((d, i) => f.plan(70200 + i, d, 'godkendt', athleteId))
  return f
}
async function vis(t, idag) {
  const dom = hostFixture(), root = createRoot(dom.host), f = sendt()
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(h(ApprovedPlanShopping, { enabled: true, athleteId, today: idag, client: f.client })); await tick() })
  await act(async () => { await tick() })
  const bokse = () => all(dom.host, 'input').filter(n => /^Indkøb /.test(n.getAttribute('aria-label') ?? ''))
  return { dom, bokse, labels: () => bokse().map(n => n.getAttribute('aria-label')),
    valgte: () => bokse().filter(n => propsOf(n).checked).map(n => n.getAttribute('aria-label')),
    fravaelg: async n => { await act(async () => { propsOf(n).onChange({ currentTarget: { checked: false } }); await tick() }) } }
}
const navne = datoer => datoer.map(d => `Indkøb ${danskDato(d)}`)

test('3966 (a): søndag aften før planugen har knapperne samme dage som den valgte uge', async t => {
  const r = await vis(t, dag(start, -1))
  assert.deepEqual(r.labels(), navne(uge))
  assert.deepEqual(r.valgte(), navne(uge))
})

test('3966 (b): planen starter om to dage, knapperne er planugens dage og alle kan fravælges', async t => {
  const r = await vis(t, dag(start, -2))
  assert.deepEqual(r.labels(), navne(uge))
  assert.deepEqual(r.valgte(), navne(uge))
  await r.fravaelg(r.bokse()[6])
  assert.deepEqual(r.valgte(), navne(uge.slice(0, 6)))
})

test('3966 (c): midt i planugen er knapperne uændret de resterende dage fra i dag', async t => {
  const r = await vis(t, uge[3])
  assert.deepEqual(r.labels(), navne(uge.slice(3)))
})
