import test from 'node:test'
import assert from 'node:assert/strict'
import { openPortalPlan } from './portalModel.mjs'
import { memoryStorage } from './portal.fixture.mjs'

// Ordre 4267 (Marc 15. dec., 4261 KONTROL): proteinprocenten kan sættes i editoren, også med beregningsgrundlag.
const profile = { id: 'protein-athlete', age: 28, bodyweight: 80, goal: 'maintain', training: { volume: 'moderate', intensity: 'moderate' } }
const template = ['Morgenmad', 'Frokost', 'Aftensmad'].map((name, i) => ({ id: `pp-${i}`, name, items: [] }))
const open = () => openPortalPlan({ enabled: true, coachId: 'pp-coach', athlete: profile, date: '2026-12-16',
  template, storage: () => memoryStorage() }).controller

test('40 % protein kan sættes med beregningsgrundlag og bruges af Generér', () => {
  const c = open()
  assert.equal(c.snapshot().calculated, true)
  assert.equal(c.set('maintenanceKcal', '3250'), true)
  assert.equal(c.set('proteinPct', '40'), true)
  assert.equal(c.snapshot().form.proteinPct, '40')
  assert.equal(c.generate(), true)
  const t = c.snapshot().planTargets
  assert.equal(Math.round(t.protein * 4 / t.kcal * 100), 40)
  assert.ok(t.carb >= 0)
})

test('tom proteinprocent giver beregningens eget gram, ugyldig procent afvises ved Generér', () => {
  const c = open(); c.set('maintenanceKcal', '3250')
  c.generate(); const base = c.snapshot().planTargets.protein
  c.set('proteinPct', '40'); c.generate()
  assert.ok(c.snapshot().planTargets.protein > base)
  c.set('proteinPct', ''); c.generate()
  assert.equal(c.snapshot().planTargets.protein, base)
  c.set('proteinPct', '90')
  assert.equal(c.generate(), false)
})
