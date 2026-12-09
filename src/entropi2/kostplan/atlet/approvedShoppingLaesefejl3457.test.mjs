// Ordre 3457: en fejl i læsningen af den sendte uge må ikke lydløst skrumpe indkøbslisten til tre dage. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import { shoppingFixture, today, athleteId, tableNames } from './approvedShopping.fixture.mjs'

const uge = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(today + 'T00:00:00Z') + i * 86400000).toISOString().slice(0, 10))
const sendtUge = () => {
  const f = shoppingFixture()
  f.data[tableNames[1]][0].effective_from = today
  uge.slice(1).forEach((d, i) => f.plan(70200 + i, d, 'godkendt', athleteId))
  return f
}
// Første læsning af ugens planer fejler (net-hik); alle andre læsninger svarer som før.
const fejlFoersteUgelaesning = (client, maade) => {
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
  test(`3457: ugelæsning ${maade} vælger ikke lydløst tre dage, og Hent igen giver hele den sendte uge`, async t => {
    const f = sendtUge()
    const c = createApprovedShopping({ enabled: true, client: fejlFoersteUgelaesning(f.client, maade), athleteId, today })
    t.after(c.dispose)
    await c.load()
    assert.notDeepEqual(c.snapshot().dates, uge.slice(1, 4), 'standardvalget må ikke skifte til tre dage på en læsefejl')
    assert.equal(await c.load(), true)
    assert.deepEqual(c.snapshot().result.dates, uge)
  })
}

test('3457: uden en sendt uge (læsning lykkes) er standardvalget stadig de tre næste dage', async t => {
  const f = shoppingFixture()
  const c = createApprovedShopping({ enabled: true, client: f.client, athleteId, today })
  t.after(c.dispose)
  assert.equal(await c.load(), true)
  assert.deepEqual(c.snapshot().result.dates, uge.slice(1, 4))
})
