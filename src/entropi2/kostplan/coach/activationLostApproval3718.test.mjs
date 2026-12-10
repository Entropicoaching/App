// 3718: efter en tabt godkendelse siger coachens status ikke "kontrollen fejlede",
// kun én genforsøgsknap vises ad gangen, og onActivated kaldes kun ved bekræftet aktivering.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { openPortalPlan } from './portalModel.mjs'
import { coachPlanView } from './view.mjs'
import PlanActivation, { startPlanActivation } from './activation.mjs'
import { confirmedActivation } from './PortalPlan.mjs'
import { syntheticTables, tableNames, flush } from './activation.fixture.mjs'
import { memoryStorage } from './portal.fixture.mjs'
import { FOODS } from '../foedevarer/index.mjs'

const scope = { athleteId: 'synthetic-athlete', date: '2026-11-05' }
const settle = async () => { for (let i = 0; i < 5; i++) await flush() }
async function savedEditor() {
  const storage = memoryStorage()
  const c = openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete: { id: scope.athleteId, protein_target: 120 },
    date: scope.date, storage: () => storage,
    template: [{ id: 'meal', name: 'Synthetic meal', items: [{ foodId: FOODS[0].id, grams: 100 }] }] }).controller
  c.set('maintenanceKcal', 2400); c.set('fat', 70); assert.equal(c.generate(), true); assert.equal(await c.save(), true)
  return c
}
function failingApproval(times = 1) {
  let left = times
  return syntheticTables({ before(call) {
    if (call.table === tableNames[2] && call.action === 'insert' && left > 0) { left--; throw Error('Synthetic 500') }
  } })
}
// Begge steder, hvor coachen kan se en aktiveringsknap: PlanActivation og selve visningen.
const screen = c => renderToStaticMarkup(h(PlanActivation, { controller: c, ...scope, client: {} }))
  + renderToStaticMarkup(coachPlanView(h, c.snapshot(), c))
// Kun knapper, coachen kan trykke på (en låst knap tæller ikke).
const knapper = c => { const html = screen(c); return ['Aktivér igen', 'Kontrollér aktivering igen', 'Aktivér for atleten']
  .filter(name => [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].some(([, attrs, text]) => text === name && !/disabled/.test(attrs))) }

test('tabt godkendelse efter lykket kontrol: status siger ikke at kontrollen fejlede', async () => {
  const f = failingApproval(), c = await savedEditor()
  const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  try {
    assert.equal(c.snapshot().activationState, 'ready')
    assert.equal(await c.activate(), false)
    assert.equal(f.data[tableNames[2]].length, 0)
    const html = screen(c)
    assert.doesNotMatch(html, /kontrollen fejlede/)
    assert.match(html, /Kontrollen virkede, men godkendelsen blev ikke bekræftet/)
    assert.equal(c.snapshot().activationState, 'unconfirmed')
    assert.equal(c.snapshot().activationPending, true)
  } finally { stop() }
})

test('en fejlet kontrol hedder stadig kontrollen fejlede', async () => {
  const f = syntheticTables({ error: '42501' }), c = await savedEditor()
  const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  try {
    assert.equal(c.snapshot().activationState, 'error')
    assert.match(screen(c), /kontrollen fejlede/)
    assert.deepEqual(knapper(c), ['Kontrollér aktivering igen'])
  } finally { stop() }
})

test('fejler kontrollen under et genforsøg, hedder det kontrollen fejlede, og Aktivér igen er stadig eneste knap', async () => {
  const f = failingApproval(), c = await savedEditor()
  const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  try {
    assert.equal(await c.activate(), false)
    f.options.error = '42501'
    assert.equal(await c.retryActivation(), false)
    assert.equal(c.snapshot().activationState, 'error')
    assert.match(screen(c), /kontrollen fejlede/)
    assert.doesNotMatch(screen(c), /Kontrollen virkede/)
    assert.deepEqual(knapper(c), ['Aktivér igen'])
    delete f.options.error
    assert.equal(await c.retryActivation(), true)
    for (const table of tableNames) assert.equal(f.data[table].length, 1, table)
  } finally { stop() }
})

test('kun én genforsøgsknap ad gangen: efter fejl, efter fejlet genforsøg og efter kontrol', async () => {
  const f = failingApproval(2), c = await savedEditor()
  let stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  try {
    assert.deepEqual(knapper(c), ['Aktivér for atleten'])
    assert.equal(await c.activate(), false)
    assert.deepEqual(knapper(c), ['Aktivér igen'])
    assert.equal(await c.retryActivation(), false)
    assert.deepEqual(knapper(c), ['Aktivér igen'])
    // Kontrollér (fx efter genåbning af siden) giver den kendte Aktivér for atleten, stadig kun én knap.
    stop(); stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
    assert.equal(c.snapshot().activationPending, true)
    assert.deepEqual(knapper(c), ['Aktivér for atleten'])
    assert.equal(await c.activate(), true)
    for (const table of tableNames) assert.equal(f.data[table].length, 1, table)
    assert.deepEqual(knapper(c), [])
  } finally { stop() }
})

test('onActivated kaldes kun ved bekræftet aktivering, også ved genforsøg', async () => {
  const f = failingApproval(2), c = await savedEditor()
  const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  let calls = 0
  const onActivated = () => { calls++ }
  try {
    assert.equal(await confirmedActivation(c, 'activate', onActivated), false); assert.equal(calls, 0)
    assert.equal(await confirmedActivation(c, 'retryActivation', onActivated), false); assert.equal(calls, 0)
    assert.equal(await confirmedActivation(c, 'retryActivation', onActivated), true); assert.equal(calls, 1)
    assert.equal(c.snapshot().publishedVersion, c.snapshot().version)
    // Efter lykket genforsøg er status bekræftet, ikke en tidligere fejl.
    assert.equal(c.snapshot().activationState, 'ready')
    assert.equal(c.snapshot().activationError, null)
    assert.match(screen(c), /svarer til atletens bekræftede aktive plan/)
    assert.doesNotMatch(screen(c), /kontrollen fejlede|godkendelsen blev ikke bekræftet/)
    // Efter bekræftet aktivering giver et nyt tryk hverken skrivning eller nyt kald.
    const writes = f.writes().length
    assert.equal(await confirmedActivation(c, 'retryActivation', onActivated), false)
    assert.equal(await confirmedActivation(c, 'activate', onActivated), false)
    assert.equal(calls, 1); assert.equal(f.writes().length, writes)
  } finally { stop() }
})

test('et genforsøg der svarer ja uden bekræftet version kalder ikke onActivated', async () => {
  // Som PortalPlan før 3718: retryActivation kaldte onActivated på ethvert ja.
  let snapshot = { publishedVersion: null, activationPending: true }
  const controller = { snapshot: () => snapshot, retryActivation: async () => { snapshot = { ...snapshot }; return true } }
  let calls = 0
  assert.equal(await confirmedActivation(controller, 'retryActivation', () => { calls++ }), true)
  assert.equal(calls, 0)
})

test('genforsøg har samme vagter som første aktivering: tabt svar efter gemt godkendelse skriver ikke igen', async () => {
  const f = syntheticTables({ lost: tableNames[2] }), c = await savedEditor()
  const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
  let calls = 0
  try {
    assert.equal(await c.activate(), false)
    assert.equal(c.snapshot().canRetryActivation, true)
    const writes = f.writes().length
    // Genforsøget kontrollerer først; den gemte godkendelse bekræftes uden ny skrivning.
    await confirmedActivation(c, 'retryActivation', () => { calls++ })
    assert.equal(calls, 1)
    assert.equal(f.writes().length, writes)
    assert.equal(c.snapshot().activationPending, false)
    assert.equal(c.snapshot().canRetryActivation, false)
    assert.equal(c.snapshot().activationState, 'ready')
    assert.match(screen(c), /svarer til atletens bekræftede aktive plan/)
    assert.equal(await c.retryActivation(), false)
    assert.equal(f.writes().length, writes)
    for (const table of tableNames) assert.equal(f.data[table].length, 1, table)
  } finally { stop() }
})
