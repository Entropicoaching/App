import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { openPortalPlan, draftKey } from './portalModel.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import { memoryStorage } from './portal.fixture.mjs'

// 3098: ny klient uden profilberegning; coachen har kun vejningen fra appen.
const date = '2026-12-09'
const athlete = { id: 'synthetic-ny', name: 'Syntetisk klient' }
const weightLogs = [{ athlete_id: 'synthetic-ny', weight: 82.4, logged_at: '2026-12-09T09:00:00Z' }]
const template = [{ id: 'synthetic-meal', name: 'Syntetisk måltid', items: [{ foodId: FOODS[0].id, grams: 250 }] }]
const open = (extra = {}, storage = memoryStorage()) =>
  ({ ...openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete, date, template, storage: () => storage, ...extra }), storage })

test('3098: vejning forudfylder vedligehold, protein og fedt, så coachen kun retter', () => {
  const { controller, suggestion } = open({ weightLogs })
  const form = controller.snapshot().form
  assert.equal(form.maintenanceKcal, 2470); assert.equal(form.protein, 155); assert.equal(form.fat, 65)
  assert.equal(suggestion.weight, 82.4)
  assert.equal(controller.generate(), true)
  assert.deepEqual(controller.snapshot().planTargets, { kcal: 2470, protein: 155, carb: 316.25, fat: 65 })
})

test('3098: coachens proteinmål vinder over forslaget; profilvægt bruges uden vejning', () => {
  const form = open({ athlete: { ...athlete, protein_target: 170, bodyweight: 70 } }).controller.snapshot().form
  assert.deepEqual([form.maintenanceKcal, form.protein, form.fat], [2100, 170, 55])
})

test('3098: uden vægt eller med voksen profilberegning udfyldes intet', () => {
  for (const extra of [{}, { weightLogs: [] }, { weightLogs: [{ ...weightLogs[0], athlete_id: 'synthetic-anden' }] },
    { weightLogs: [{ ...weightLogs[0], weight: 3 }] }]) {
    const { controller, suggestion } = open(extra)
    assert.equal(suggestion, null); assert.equal(controller.snapshot().form.maintenanceKcal, ''); assert.equal(controller.snapshot().form.fat, '')
  }
  const voksen = open({ weightLogs, athlete: { ...athlete, age: 30, bodyweight: 82, goal: 'maintain' } })
  assert.equal(voksen.suggestion, null); assert.equal(voksen.controller.snapshot().form.fat, '')
})

test('3098: et forudfyldt felt, coachen retter, gemmes med coachens tal i de samme felter', async () => {
  const { controller, storage } = open({ weightLogs })
  controller.set('maintenanceKcal', '2600'); controller.set('protein', '160')
  assert.equal(controller.generate(), true)
  assert.equal(await controller.save(), true)
  const saved = JSON.parse(storage.data.get(draftKey('synthetic-coach', athlete.id, date)))
  assert.deepEqual(saved.plan.targets, { kcal: 2600, protein: 160, carb: 343.75, fat: 65 })
  assert.deepEqual(Object.keys(saved.plan.targets).sort(), ['carb', 'fat', 'kcal', 'protein'])
  assert.equal(saved.form.maintenanceKcal, '2600'); assert.equal(saved.form.fat, 65)
})

test('3098: coachens Kost & mål giver vejningerne videre til kostplanen', () => {
  const kobling = readFileSync(new URL('../../kostMaalKobling.mjs', import.meta.url), 'utf8')
  assert.match(kobling, /h\(PortalPlan, \{[^}]*weightLogs: weight\.rows/)
  const portal = readFileSync(new URL('./PortalPlan.mjs', import.meta.url), 'utf8')
  assert.match(portal, /weightLogs: props\.weightLogs/)
})
