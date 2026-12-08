import test from 'node:test'
import assert from 'node:assert/strict'
import { laesEnkelKost } from './EnkelKost.mjs'
import { NY_KOSTUGE_TEKST } from '../kostplan/atlet/nyKostuge.mjs'

// Ordre 3332: kun syntetiske data og faste datoer.
const plan = { names: ['Morgenmad', 'Frokost'], protein: 120 }
const klar = { status: 'ready', todayNames: ['Morgenmad'], todayProtein: 30 }
const base = { athleteId: 'synthetic-athlete', today: '2026-12-08', client: {} }
function laes(over) {
  const kald = { hul: 0 }
  const svar = laesEnkelKost({ ...base, readPlan: async () => null, readMeals: async () => ({ status: 'ready', todayNames: [] }),
    kostKlient: true, readHul: async () => { kald.hul++; return true }, ...over })
  return svar.then(v => ({ ...v, kald }))
}

test('3332: kostklient uden plan og med hul får "Ny kostuge er på vej"', async () => {
  const v = await laes({})
  assert.equal(v.model, null)
  assert.equal(v.hul, true)
  assert.equal(NY_KOSTUGE_TEKST, 'Ny kostuge er på vej fra Marc')
})

test('3332: kostklient med plan i dag (ingen hul) ser planen, ikke hul-teksten', async () => {
  const v = await laes({ readPlan: async () => plan, readMeals: async () => klar, readHul: async () => false })
  assert.equal(v.model.antal, 2)
  assert.equal(v.hul, false)
})

test('3332: hul vinder over en udløbet plan, som i fuld Hjem', async () => {
  const v = await laes({ readPlan: async () => plan, readMeals: async () => klar })
  assert.equal(v.model, null)
  assert.equal(v.hul, true)
})

test('3332: ikke-kostklient ser intet nyt og hul læses ikke', async () => {
  const v = await laes({ kostKlient: false })
  assert.deepEqual({ model: v.model, hul: v.hul }, { model: null, hul: false })
  assert.equal(v.kald.hul, 0)
})

test('3332: hul false uden plan giver intet; læsefejl giver ingen tekst', async () => {
  const v = await laes({ readHul: async () => false })
  assert.deepEqual({ model: v.model, hul: v.hul }, { model: null, hul: false })
  await assert.rejects(laes({ readHul: async () => { throw Error('synthetic') } }))
  await assert.rejects(laes({ readPlan: async () => { throw Error('synthetic') } }))
})
