// 3599: busy-vagt for setAdvice og importMealDraft, og PortalPlan-ledningen til kontroller-igen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import PortalPlan from './PortalPlan.mjs'
import { openPortalPlan } from './portalModel.mjs'
import { startPlanActivation } from './activation.mjs'
import { MEAL_DRAFT_SCHEMA } from './mealDraft.mjs'
import { sessionReactDocument } from '../../session/sessionQuickSetReactDom.mjs'
import { syntheticTables, tableNames, flush } from './activation.fixture.mjs'
import { memoryStorage } from './portal.fixture.mjs'
import { FOODS } from '../foedevarer/index.mjs'

const scope = { coachId: 'synthetic-coach', athleteId: 'synthetic-athlete', date: '2026-11-05' }
const athlete = { id: scope.athleteId, protein_target: 120 }
const settle = async () => { await flush(); await flush() }
const editor = storage => openPortalPlan({ enabled: true, coachId: scope.coachId, athlete, date: scope.date, storage: () => storage,
  template: [{ id: 'meal', name: 'Synthetic meal', items: [{ foodId: FOODS[0].id, grams: 100 }] }] }).controller
const draft = grams => JSON.stringify({ schema: MEAL_DRAFT_SCHEMA, coachId: scope.coachId, athleteId: scope.athleteId, date: scope.date,
  meals: [{ id: 'm0', name: '08:00 Syntetisk', items: [{ foodId: FOODS[0].id, grams }] }] })
async function saved(c) {
  c.set('maintenanceKcal', 2400); c.set('fat', 70)
  assert.equal(c.generate(), true); assert.equal(await c.save(), true)
}

test('setAdvice og importMealDraft afvises, mens gem koerer, og virker bagefter', async () => {
  const c = editor(memoryStorage()); await saved(c)
  assert.equal(c.editGrams(0, 0, 150), true)
  const pending = c.save()
  assert.equal(c.snapshot().busy, 'save')
  const version = c.snapshot().version, meals = c.snapshot().meals
  assert.equal(c.setAdvice('Spis rolig'), false)
  assert.equal(c.snapshot().portionGuidance, '')
  assert.equal(c.importMealDraft(draft(80), version), false)
  assert.equal(c.snapshot().version, version)
  assert.equal(c.snapshot().meals, meals)
  assert.equal(c.snapshot().error, null)
  await pending
  assert.equal(c.snapshot().busy, null)
  assert.equal(c.setAdvice('Spis rolig'), true)
  assert.equal(c.snapshot().portionGuidance, 'Spis rolig')
})

test('setAdvice og importMealDraft afvises under afventende aktivering med dansk besked', async () => {
  for (const act of [c => c.setAdvice('Spis rolig'), c => c.importMealDraft(draft(80), c.snapshot().version)]) {
    const f = syntheticTables({ lost: tableNames[2] }), c = editor(memoryStorage()); await saved(c)
    const stop = startPlanActivation({ controller: c, ...scope, client: f.client }); await settle()
    assert.equal(await c.activate(), false)
    assert.equal(c.snapshot().activationPending, true)
    c.setActivationAdapter(null); stop()
    const version = c.snapshot().version
    assert.equal(act(c), false)
    assert.equal(c.snapshot().version, version)
    assert.equal(c.snapshot().portionGuidance, '')
    assert.match(c.snapshot().error, /Aktiveringen afventer bekræftelse/)
  }
})

test('importMealDraft med gammel version afvises uden at parse eller aendre noget', async () => {
  const c = editor(memoryStorage()); await saved(c)
  const version = c.snapshot().version
  assert.equal(c.importMealDraft(draft(80), version - 1), false)
  assert.equal(c.snapshot().version, version)
  assert.equal(c.snapshot().error, null)
})

// 3828: efter 3718 er der kun én genforsøgsknap, Aktivér igen, som tjekker serveren før skrivning.
test('mounted PortalPlan: kontroller igen, der bekraefter tabt aktivering, genlaeser aktivrapporten', async () => {
  const storage = memoryStorage(), c = editor(storage), f = syntheticTables({ lost: tableNames[2] })
  await saved(c)
  const doc = sessionReactDocument(), host = doc.createElement('div'); doc.body.append(host)
  const create = doc.createElement
  doc.createElement = tag => {
    const node = create(tag)
    if (tag === 'select') Object.defineProperty(node, 'options', { get: () => node.querySelectorAll('option') })
    if (tag === 'option') Object.defineProperty(node, 'value', {
      get: () => node.getAttribute('value') ?? node.textContent,
      set: value => { node.setAttribute('value', value) },
    })
    return node
  }
  const replacements = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true, localStorage: storage }
  const originals = new Map(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const props = { enabled: true, coachId: scope.coachId, athlete, date: scope.date, today: scope.date,
    session: { user: { id: scope.coachId } }, client: f.client,
    nutritionRead: { ...scope, state: 'ready', complete: true, mealLogs: [], weightLogs: [] } }
  let root
  const button = label => host.querySelectorAll('button').find(n => n.textContent === label)
  const click = node => host.dispatch('click', { target: node, button: 0, bubbles: true })
  try {
    root = createRoot(host)
    await act(async () => { root.render(h(PortalPlan, props)); await settle() })
    const details = host.querySelectorAll('details').find(n => n.querySelector('summary')?.textContent === 'Kostplan')
    await act(async () => { details.open = true; details.dispatch('toggle', { target: details }); await settle() })
    await act(async () => { click(button('Aktivér for atleten')); await settle() })
    assert.ok(button('Aktivér igen'))
    assert.ok(/afventer|uafklaret/.test(host.textContent))
    assert.ok(!/bekræftet aktiv kostplan/.test(host.textContent))
    const before = f.calls.length
    await act(async () => { click(button('Aktivér igen')); await settle() })
    assert.ok(/bekræftet aktiv kostplan/.test(host.textContent))
    assert.ok(!/afventer|uafklaret/.test(host.textContent))
    assert.ok(f.calls.length > before)
  } finally {
    try { if (root) await act(async () => root.unmount()) }
    finally {
      for (const [key, descriptor] of originals) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor)
        else delete globalThis[key]
      }
    }
  }
})
