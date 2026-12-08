import test from 'node:test'
import assert from 'node:assert/strict'
import { laesEnkelKost, visKostTalUdenPlan } from './EnkelKost.mjs'

// Ordre 3337 og 3342: kun syntetiske data og faste datoer. Kosttallet kommer fra readMeals (meal_logs), ikke nutritionToday.
const today = '2026-12-08'
const base = { athleteId: 'synthetic-athlete', today, client: {} }
const plan = { names: ['Morgenmad', 'Frokost'], protein: 120 }
const klar = { status: 'ready', today: 1, todayNames: ['Morgenmad'], todayProtein: 30, todayKcal: 1200 }
async function afgoer({ readPlan = async () => null, kostKlient = true, meals = klar, readHul = async () => false }) {
  const v = await laesEnkelKost({ ...base, readPlan, readMeals: async () => meals, kostKlient, readHul })
  return { ...v, vis: visKostTalUdenPlan({ ...v, kostKlient }) }
}

test('3342: uden plan med logget mad vises kcal og protein fra readMeals', async () => {
  const v = await afgoer({})
  assert.equal(v.vis, true)
  assert.equal(v.kostTal, 'Kost i dag: 1.200 kcal · 30 g protein')
})

test('3342: kun protein logget giver kun protein', async () => {
  assert.equal((await afgoer({ meals: { ...klar, todayKcal: 0 } })).kostTal, 'Kost i dag: 30 g protein')
})

test('3342: ingen måltider eller læsefejl giver samme tomme tilstand', async () => {
  for (const meals of [{ status: 'ready', today: 0, todayNames: [], todayProtein: 0, todayKcal: 0 }, { status: 'error' }, null]) {
    const v = await afgoer({ meals })
    assert.equal(v.vis, false)
    assert.equal(v.kostTal, null)
  }
})

test('3337: med plan er vejen uændret (model, ingen ekstra linje)', async () => {
  const v = await afgoer({ readPlan: async () => plan })
  assert.equal(v.model.antal, 2)
  assert.equal(v.vis, false)
})

test('3337: ikke kostklient ser ingen linje', async () => {
  assert.equal((await afgoer({ kostKlient: false })).vis, false)
})

test('3337: hul-besked fra 3332 giver ikke dobbelt linje', async () => {
  const v = await afgoer({ readHul: async () => true })
  assert.equal(v.hul, true)
  assert.equal(v.vis, false)
})
