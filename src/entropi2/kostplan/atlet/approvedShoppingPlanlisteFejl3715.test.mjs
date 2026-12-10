// Ordre 3715: læsefejl på planlisten må ikke tavst skifte standardvalget til tre dage. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import { shoppingFixture, today, athleteId, tableNames } from './approvedShopping.fixture.mjs'

const uge = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(today + 'T00:00:00Z') + i * 86400000).toISOString().slice(0, 10))
const nu = f => {
  f.data[tableNames[1]][0].effective_from = today
  uge.slice(1).forEach((d, i) => f.plan(70200 + i, d, 'godkendt', athleteId))
  return f
}
const controller = f => createApprovedShopping({ enabled: true, client: f.client, athleteId, today })

// Pakker klienten, så planlistens læsning (den med order) fejler, mens fejl er sand.
const medFejl = (f, tilstand) => ({ ...f, client: { from: table => {
  const q = f.client.from(table); let sorteret = false
  const p = new Proxy(q, { get(m, k) {
    if (k === 'then') return sorteret && tilstand.fejl
      ? (res, rej) => (tilstand.kast ? Promise.reject(Error('Synthetic netfejl')) : Promise.resolve({ data: null, error: { code: 'XX000' } })).then(res, rej)
      : m.then.bind(m)
    const v = m[k]
    if (typeof v !== 'function') return v
    return (...a) => { if (k === 'order') sorteret = true; const r = v.apply(m, a); return r === m ? p : r }
  } })
  return p
} } })

for (const [navn, kast] of [['kastet fejl', true], ['fejlsvar', false]]) {
  test(`3715: planlisten kan ikke læses (${navn}): dansk fejl, valget forbliver uændret, og igen virker`, async t => {
    const tilstand = { fejl: true, kast }
    const c = controller(medFejl(nu(shoppingFixture()), tilstand)); t.after(c.dispose)
    assert.equal(await c.load(), false)
    const s = c.snapshot()
    assert.equal(s.phase, 'incomplete')
    assert.equal(s.complete, false)
    assert.deepEqual(s.dates, uge)
    assert.ok(s.affected.length > 0 && s.affected.every(a => a.reason === 'Planlisten kunne ikke læses. Prøv igen'))
    tilstand.fejl = false
    assert.equal(await c.load(), true)
    assert.deepEqual(c.snapshot().result.dates, uge)
  })
}

test('3715: en tom planliste er stadig ikke en fejl (tre næste dage som før)', async t => {
  const f = shoppingFixture(), c = controller(f); t.after(c.dispose)
  assert.equal(await c.load(), true)
  assert.deepEqual(c.snapshot().result.dates, uge.slice(1, 4))
})
