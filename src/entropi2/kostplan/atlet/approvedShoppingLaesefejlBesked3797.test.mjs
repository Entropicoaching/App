// Ordre 3797: læsefejl på ugens planliste er ikke tavs i indkøbslisten, og to godkendte planer samme dato tæller én gang.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import ApprovedPlanShopping from './ApprovedPlanShopping.mjs'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import { shoppingFixture, today, athleteId } from './approvedShopping.fixture.mjs'
import { all, propsOf, tick, button, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const dag = n => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const besked = /Ugens plan kunne ikke læses/
// Ugen er i går til om fem dage; fixturen har allerede planen for i dag. Dag 6 ligger efter ugen.
const sendtUge = () => {
  const f = shoppingFixture()
  ;[-1, 1, 2, 3, 4, 5].forEach((n, i) => f.plan(79700 + i, dag(n), 'godkendt', athleteId))
  return f
}
// Første læsning af planlisten fejler (derfor uden StrictMode, der ellers bruger fejlen på den første montering); alle andre læsninger svarer som før.
const fejlFoerste = (client, maade) => {
  let fejlet = false
  return { ...client, from(table) {
    if (table !== 'kostplan_v1_plans' || fejlet) return client.from(table)
    fejlet = true
    if (maade === 'kaster') return { select() { throw Error('net') } }
    const chain = { select: () => chain, eq: () => chain, order: () => chain, limit: () => chain,
      then: (ok, nej) => Promise.resolve({ data: null, error: { message: 'net' } }).then(ok, nej) }
    return chain
  } }
}

for (const maade of ['error', 'kaster']) {
  test(`3797: læsefejl (${maade}) på planlisten markeres, og Hent igen fjerner markeringen og dagen efter ugen`, async t => {
    const f = sendtUge()
    const c = createApprovedShopping({ enabled: true, client: fejlFoerste(f.client, maade), athleteId, today }); t.after(c.dispose)
    await c.load()
    assert.equal(c.snapshot().weekUnread, true)
    assert.equal(await c.load(), true)
    assert.equal(c.snapshot().weekUnread, false)
    assert.deepEqual(c.snapshot().outside, [dag(6)])
    assert.ok(!c.snapshot().result.dates.includes(dag(6)))
  })
}

test('3797: to godkendte planer samme dato tæller én gang, så ugens slut kendes', async t => {
  const f = sendtUge()
  f.plan(79720, dag(2), 'godkendt', athleteId); f.plan(79721, dag(4), 'godkendt', athleteId)
  const c = createApprovedShopping({ enabled: true, client: f.client, athleteId, today }); t.after(c.dispose)
  assert.equal(await c.load(), true)
  assert.equal(c.snapshot().weekUnread, false)
  assert.deepEqual(c.snapshot().outside, [dag(6)])
  assert.ok(!c.snapshot().result.dates.includes(dag(6)))
})

test('3797: skærmen viser en dansk linje ved læsefejl og fjerner den efter Hent igen', async t => {
  const f = sendtUge(), dom = hostFixture(), root = createRoot(dom.host), warnings = []
  const original = console.error; console.error = (...args) => warnings.push(args.map(String).join(' '))
  t.after(async () => {
    try { await act(async () => { root.unmount(); await tick() }); assert.deepEqual(warnings, []) }
    finally { console.error = original; dom.restore() }
  })
  const props = { enabled: true, athleteId, today, client: fejlFoerste(f.client, 'error'), clipboard: { writeText() {} } }
  await act(async () => { root.render(h(ApprovedPlanShopping, props)); await tick(); await tick() })
  const section = () => all(dom.host, 'section').find(n => n.getAttribute('aria-label') === 'Indkøb fra kostplanen')
  assert.match(section().textContent, besked)
  const igen = button(section(), 'Hent indkøbsgrundlag igen'); assert.ok(igen)
  await act(async () => { await propsOf(igen).onClick(); await tick() })
  assert.doesNotMatch(section().textContent, besked)
})
