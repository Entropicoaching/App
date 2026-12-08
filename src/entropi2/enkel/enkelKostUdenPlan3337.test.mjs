import test from 'node:test'
import assert from 'node:assert/strict'
import { laesEnkelKost, visKostTalUdenPlan } from './EnkelKost.mjs'
import { nutritionTodayModel } from '../home/nutritionTodayModel.mjs'

// Ordre 3337: kun syntetiske data og faste datoer.
const today = '2026-12-08'
const snap = { date: today, kcal: 1200, kcalTarget: 2400, protein: 80, proteinTarget: 160 }
const base = { athleteId: 'synthetic-athlete', today, client: {} }
const plan = { names: ['Morgenmad', 'Frokost'], protein: 120 }
const klar = { status: 'ready', todayNames: ['Morgenmad'], todayProtein: 30 }
async function afgoer({ readPlan = async () => null, kostKlient = true, snapshot = snap, readHul = async () => false }) {
  const v = await laesEnkelKost({ ...base, readPlan, readMeals: async () => klar, kostKlient, readHul })
  const kostTal = nutritionTodayModel(snapshot, today)?.text ?? null
  return { ...v, kostTal, vis: visKostTalUdenPlan({ ...v, kostKlient, kostTal }) }
}

test('3337: uden plan med data vises samme tekst som fuld Hjem', async () => {
  const v = await afgoer({})
  assert.equal(v.vis, true)
  assert.equal(v.kostTal, 'Kost i dag: 1.200 af 2.400 kcal · 80 af 160 g protein')
})

test('3337: uden plan og uden data vises intet', async () => {
  const v = await afgoer({ snapshot: null })
  assert.equal(v.vis, false)
  assert.equal((await afgoer({ snapshot: { ...snap, date: '2026-12-07' } })).vis, false)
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
