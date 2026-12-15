// 4222: e2e-fixturen giver Fridas tal, ikke et fast tal. Banan 130 g er omkring 115 kcal og under 2 g protein.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fridaFood } from '../../../../e2e/frida-foedevare-4222.mjs'
import { seed } from '../../../../e2e/kost-opskrifter-4206.seed.mjs'

test('4222: banan 130 g i fixturen er Frida, ikke 150 kcal og 10 g protein pr. 100 g', () => {
  const banan = fridaFood('syn:b', 'Banan')
  const kcal = banan.nutrientsPer100g.energyKcal * 130 / 100
  const protein = banan.nutrientsPer100g.proteinG * 130 / 100
  assert.ok(Math.abs(kcal - 115) <= 2, `${kcal} kcal`)
  assert.ok(protein < 2, `${protein} g protein`)
})

test('4222: ukendt fødevare får intet tal', () => {
  const ukendt = fridaFood('syn:x', 'Findes ikke i Frida')
  assert.equal(ukendt.nutrientsPer100g.energyKcal, null)
  assert.equal(ukendt.nutrientsPer100g.proteinG, null)
})

test('4222: seed 4206 har ikke længere fast 150 kcal på alle varer', () => {
  const v = seed(new Date('2026-12-15T12:00:00Z')).tables.kostplan_v1_versions[0]
  const kcal = new Set(JSON.stringify(v).match(/"energyKcal":[\d.]+/g))
  assert.ok(kcal.size > 3, [...kcal].join())
  assert.ok(!kcal.has('"energyKcal":150'))
})
