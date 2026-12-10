// 3657: fejler selve godkendelsen, skal coachen kunne prøve samme aktivering igen
// fra visningen. Genforsøget bruger samme kladde og samme operation: én version, én godkendelse.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { openPortalPlan } from './portalModel.mjs'
import { coachPlanView } from './view.mjs'
import { startPlanActivation } from './activation.mjs'
import { syntheticTables, tableNames, flush } from './activation.fixture.mjs'
import { memoryStorage } from './portal.fixture.mjs'
import { FOODS } from '../foedevarer/index.mjs'

const scope = { athleteId: 'synthetic-athlete', date: '2026-11-05' }
const settle = async () => { await flush(); await flush() }
async function savedEditor() {
  const storage = memoryStorage()
  const c = openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete: { id: scope.athleteId, protein_target: 120 },
    date: scope.date, storage: () => storage,
    template: [{ id: 'meal', name: 'Synthetic meal', items: [{ foodId: FOODS[0].id, grams: 100 }] }] }).controller
  c.set('maintenanceKcal', 2400); c.set('fat', 70); assert.equal(c.generate(), true); assert.equal(await c.save(), true)
  return c
}
// Godkendelsen afvises én gang, før noget gemmes (som et 500-svar fra serveren).
function failingApproval(times = 1) {
  let left = times
  return syntheticTables({ before(call) {
    if (call.table === tableNames[2] && call.action === 'insert' && left > 0) { left--; throw Error('Synthetic 500') }
  } })
}
const html = c => renderToStaticMarkup(coachPlanView(h, c.snapshot(), c))

test('fejlet godkendelse giver dansk besked og Aktivér igen, som genbruger samme kladde', async () => {
  const f = failingApproval(), c = await savedEditor()
  const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  try {
    assert.equal(await c.activate(), false)
    assert.equal(f.data[tableNames[2]].length, 0)
    const efterFejl = html(c)
    assert.match(efterFejl, /Aktiveringen fejlede/)
    assert.match(efterFejl, />Aktivér igen</)
    assert.equal(c.snapshot().canRetryActivation, true)
    // Dobbelttryk: kun ét genforsøg når frem.
    const [first, second] = await Promise.all([c.retryActivation(), c.retryActivation()])
    assert.deepEqual([first, second].sort(), [false, true])
    assert.equal(c.snapshot().activationPending, false)
    assert.match(c.snapshot().message, /Planen er aktiveret for atleten/)
    for (const table of tableNames) assert.equal(f.data[table].length, 1, table)
    assert.doesNotMatch(html(c), />Aktivér igen</)
  } finally { stop() }
})

test('genforsøg der fejler igen bevarer samme uafklarede operation og kan prøves igen', async () => {
  const f = failingApproval(2), c = await savedEditor()
  const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  try {
    assert.equal(await c.activate(), false)
    assert.equal(await c.retryActivation(), false)
    assert.equal(c.snapshot().canRetryActivation, true)
    assert.match(html(c), />Aktivér igen</)
    assert.equal(await c.retryActivation(), true)
    for (const table of tableNames) assert.equal(f.data[table].length, 1, table)
  } finally { stop() }
})

test('efter Kontrollér aktivering igen sender den ene aktiveringsknap samme operation', async () => {
  const f = failingApproval(), c = await savedEditor()
  const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  assert.equal(await c.activate(), false)
  stop()
  const again = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  try {
    assert.equal(c.snapshot().activationPending, true)
    assert.equal(c.snapshot().canRetryActivation, true)
    const efterKontrol = html(c)
    assert.match(efterKontrol, /Aktiveringen fejlede/)
    // Kun én knap ad gangen: efter kontrollen er det den kendte Aktivér for atleten.
    assert.doesNotMatch(efterKontrol, />Aktivér igen</)
    assert.match(efterKontrol, />Aktivér for atleten</)
    assert.equal(await c.activate(), true)
    for (const table of tableNames) assert.equal(f.data[table].length, 1, table)
  } finally { again() }
})

test('ingen Aktivér igen uden en tidligere aktivering i denne session', async () => {
  const f = syntheticTables(), c = await savedEditor()
  const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  try {
    assert.equal(c.snapshot().canRetryActivation, false)
    assert.equal(await c.retryActivation(), false)
    assert.doesNotMatch(html(c), />Aktivér igen</)
    assert.equal(f.data[tableNames[2]].length, 0)
  } finally { stop() }
})
