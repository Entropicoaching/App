import test from 'node:test'
import assert from 'node:assert/strict'
import { createNutritionController } from './controller.mjs'
import { mountNutrition } from './view.mjs'
import { syntheticHost, flush } from './synthetic-dom.mjs'

const date = '2026-11-03'
const row = (values = {}) => ({ athlete_id: 'synthetic-macro', date, meal: 'Syntetisk måltid',
  kcal: 200, protein: 20, carb: 30, fat: 7.5, ...values })
async function mounted(t, rows) {
  const controller = createNutritionController({ enabled: true,
    athlete: { id: 'synthetic-macro', protein_target: 100, kcal_target: 2000 }, date,
    storage: { getItem() { return null }, setItem() {} },
    contracts: { async load() { return rows }, async save() { return true } } })
  const host = syntheticHost()
  t.after(mountNutrition(host, controller, { clock: () => new Date(2026, 10, 3, 12) }))
  await flush()
  return host
}
const texts = (host, tag) => host.querySelectorAll(tag).map(n => n.textContent)

test('Kost viser kulhydrat og fedt på måltidslinjen og i Registreret indtag', async t => {
  const host = await mounted(t, [row(), row({ carb: '12,5', fat: 2 })])
  const small = texts(host, 'small')
  assert.ok(small.includes('200 kcal · 20 g protein · 30 g kulhydrat · 7,5 g fedt'), small.join('|'))
  assert.ok(small.includes('200 kcal · 20 g protein · 12,5 g kulhydrat · 2 g fedt'), small.join('|'))
  const p = texts(host, 'p')
  assert.ok(p.includes('Kulhydrat: 42,5 g'), p.join('|'))
  assert.ok(p.includes('Fedt: 9,5 g'), p.join('|'))
  assert.ok(p.includes('Energi: 400 kcal') && p.includes('Protein: 40 g'))
})
