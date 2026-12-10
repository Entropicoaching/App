import test from 'node:test'
import assert from 'node:assert/strict'
import { editorLaast, retDagTilladt } from './PortalPlan.mjs'
import { openPortalPlan } from './portalModel.mjs'
import { memoryStorage } from './portal.fixture.mjs'

const athlete = { id: 'synthetic-adult', age: 30, bodyweight: 80, goal: 'maintain' }

// 3630: "Ret denne dag" har samme vagt som setAdvice og datofeltet: ikke under gem eller afventende aktivering.
test('3630: Ret denne dag afvises under busy eller afventende aktivering', () => {
  assert.equal(retDagTilladt({ current: true, laast: editorLaast({ busy: true }) }), false)
  assert.equal(retDagTilladt({ current: true, laast: editorLaast({ activationPending: true }) }), false)
  assert.equal(retDagTilladt({ current: true, laast: editorLaast({ busy: false, activationPending: false }) }), true)
  assert.equal(retDagTilladt({ current: false, laast: false }), false)
  assert.equal(editorLaast(null), false)
})

test('3630: en frisk controller er ikke laast', () => {
  const { controller } = openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete, date: '2026-11-05', storage: () => memoryStorage() })
  assert.equal(editorLaast(controller.snapshot()), false)
})
