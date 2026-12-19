// Ordre 4462 (Marc 18. dec. kl. 20:41: kosten "forvirrer" en atlet). 4453's rest: Indkøb på Kost i dag talte som standard
// også andre dage end valget (13 varer mod 12 på Færdig). Standardvalget er nu valgets dage, og vælges andre dage, står
// det tydeligt hvilke. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import { indkoebKnapTekst, valgDageNote } from './ApprovedPlanShopping.mjs'
import { valgetsDage, vedValg, gemValg } from './vaelgModel4424.mjs'
import { shoppingFixture, today, athleteId, tableNames } from './approvedShopping.fixture.mjs'
import { danskDato } from './approvedShoppingModel.mjs'

const uge = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(today + 'T00:00:00Z') + i * 86400000).toISOString().slice(0, 10))
const nu = f => { f.data[tableNames[1]][0].effective_from = today; uge.slice(1).forEach((d, i) => f.plan(74620 + i, d, 'godkendt', athleteId)); return f }

test('4462: standardvalget i Indkøb er valgets dage (samme dage som Færdig), ikke resten af ugen', async t => {
  const f = nu(shoppingFixture())
  const c = createApprovedShopping({ enabled: true, client: f.client, athleteId, today, valgDage: async () => [uge[1]] }); t.after(c.dispose)
  assert.equal(await c.load(), true)
  const s = c.snapshot()
  assert.deepEqual(s.result.dates, [uge[1]])
  assert.deepEqual(s.valgDage, [uge[1]])
  assert.match(valgDageNote(s), /^Samme dage som dine valgte retter: /)
  assert.match(indkoebKnapTekst(s), /^Indkøb \(\d+ varer?\)$/)
})

test('4462: vælges andre dage, står det tydeligt hvilke, både i listen og på knappen', async t => {
  const f = nu(shoppingFixture())
  const c = createApprovedShopping({ enabled: true, client: f.client, athleteId, today, valgDage: async () => [uge[1]] }); t.after(c.dispose)
  await c.load()
  assert.equal(await c.choose([uge[0], uge[1]]), true)
  const s = c.snapshot()
  assert.deepEqual(s.result.dates, [uge[0], uge[1]])
  assert.match(valgDageNote(s), new RegExp(`Også andre dage end dine valgte retter: ${danskDato(uge[0]).replace(/[.]$/, '')}`))
  assert.match(indkoebKnapTekst(s), /, også andre dage\)$/)
  assert.equal(await c.choose([uge[2]]), true)
  assert.match(valgDageNote(c.snapshot()), new RegExp(`Dine valgte retter gælder også: ${danskDato(uge[1]).replace(/[.]$/, '')}`))
})

test('4462: uden valg (eller ved læsefejl i valget) er standardvalget uændret resten af ugen, og ingen note', async t => {
  for (const valgDage of [async () => [], async () => { throw Error('læsning') }, undefined]) {
    const f = nu(shoppingFixture())
    const c = createApprovedShopping({ enabled: true, client: f.client, athleteId, today, ...(valgDage ? { valgDage } : {}) }); t.after(c.dispose)
    assert.equal(await c.load(), true)
    assert.deepEqual(c.snapshot().result.dates, uge)
    assert.equal(valgDageNote(c.snapshot()), null)
  }
})

test('4462: valgetsDage giver præcis Færdig-visningens dage (kommende dage med retter at vælge imellem)', async () => {
  const meal = { name: 'Aftensmad', portions: [] }
  const plans = uge.map((d, i) => ({ id: `p${i}`, athlete_id: athleteId, valid_from: d, status: 'godkendt' }))
  const versions = uge.map((_, i) => ({ id: `v${i}`, plan_id: `p${i}`, version_no: 1, meals: [meal] }))
  // Valg kun i dag (låst) og i morgen: Færdig viser kun i morgen.
  const alternativer = [0, 1].flatMap(i => [0, 1].map(k => ({ version_id: `v${i}`, dagtype: i, maaltid_nr: 0, alternativ_nr: k, meal, created_at: today + 'T08:00:00Z' })))
  const tables = { kostplan_v1_plans: plans, kostplan_v1_versions: versions, kost_valg_v1_alternativer: alternativer, kost_valg_v1_valg: [] }
  const client = { from: table => {
    const filtre = [], q = { select: () => q, limit: () => q, order: () => q,
      eq: (k, v) => (filtre.push(r => r[k] === v), q), in: (k, vs) => (filtre.push(r => vs.includes(r[k])), q), gt: (k, v) => (filtre.push(r => r[k] > v), q),
      then: (ok, fejl) => Promise.resolve({ data: tables[table].filter(r => filtre.every(f => f(r))), error: null }).then(ok, fejl) }
    return q
  } }
  assert.deepEqual(await valgetsDage({ client, athleteId, today }), [uge[1]])
  assert.deepEqual(await valgetsDage({ client: { from: () => { throw Error('ingen tabel') } }, athleteId, today }), [])
})

test('4462: et gemt valg giver Indkøb besked (samme klient), så knappen tæller de valgte retter som Færdig', async () => {
  const client = { from: () => ({ upsert: async () => ({ data: null, error: null }) }) }, fejl = { from: () => ({ upsert: async () => ({ error: { message: 'nej' } }) }) }
  const set = []
  const stop = vedValg(c => set.push(c))
  await gemValg(client, [{ version_id: 'v1', maaltid_nr: 0, alternativ_nr: 1 }])
  await assert.rejects(gemValg(fejl, []))
  stop()
  await gemValg(client, [])
  assert.deepEqual(set, [client])
})
