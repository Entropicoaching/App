import test from 'node:test'
import assert from 'node:assert/strict'
import { statusLinje } from './kostIDagModel.mjs'

const snap = (planProtein, profilProtein) => ({ loaded: true, totals: { kcal: 0, protein: 0 },
  targets: { kcal: 2600, protein: planProtein }, profileTargets: { kcal: 2600, protein: profilProtein } })

test('3854 (4251): atleten ser coachens mål som målet, når planens tal er et andet', () => {
  assert.equal(statusLinje(snap(156, 160)), 'I dag 0 af 2.600 kcal · 0 af 160 g protein')
})
test('3854: ingen ekstra tekst, når plan og mål er ens eller planen mangler', () => {
  assert.equal(statusLinje(snap(160, 160)), 'I dag 0 af 2.600 kcal · 0 af 160 g protein')
  assert.equal(statusLinje({ ...snap(160, 160), targets: { kcal: 0, protein: 0 } }), 'I dag 0 af 2.600 kcal · 0 af 160 g protein')
})
