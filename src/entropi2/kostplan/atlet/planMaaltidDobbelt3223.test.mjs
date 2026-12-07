import test from 'node:test'
import assert from 'node:assert/strict'
import { createTrackedAthleteDay } from './trackerAdapter.mjs'
import { nutritionContracts } from '../../nutrition/contracts.mjs'
import { athleteId, date, source } from './day.fixture.mjs'

// 3223 (F13 i 3181): kvitteringen for et spist planmåltid ligger kun på telefonen. To enheder
// med hver sit lager kunne derfor begge indsætte planmåltidet i meal_logs. Nu læses meal_logs
// for samme atlet, dato og planmåltid lige før indsættelsen; findes rækken, bruges den.
function server() {
  const rows = [], inserts = []
  const contracts = nutritionContracts({ client: { from(table) {
    assert.equal(table, 'meal_logs')
    return {
      insert(row) {
        // Som meal_logs' primærnøgle: samme id to gange giver 23505.
        if (row.id && rows.some(item => item.id === row.id))
          return { async select() { return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } } } }
        inserts.push(row)
        const saved = { ...row, id: row.id || 'syntetisk-' + inserts.length }
        rows.push(saved)
        return { async select() { return { data: [{ id: saved.id }], error: null } } }
      },
      select() {
        const q = { eq(column, value) { assert.equal(column, 'athlete_id'); assert.equal(value, athleteId); return q },
          gte() { return q }, lte() { return q }, async order() { return { data: rows.map(row => ({ ...row })), error: null } } }
        return q
      },
    }
  } } })
  return { rows, inserts, contracts }
}
const device = () => {
  const values = new Map()
  return { getItem: key => values.get(key) ?? null, setItem(key, value) { values.set(key, value) } }
}
const open = (s, storage) => createTrackedAthleteDay({ enabled: true, athleteId, date, storage, contracts: s.contracts,
  loadPlan: async () => source().plan })

test('3223 to enheder åbne samtidig: anden enheds tryk giver ingen ny række i meal_logs', async t => {
  const s = server(), a = open(s, device()), b = open(s, device())
  t.after(a.dispose); t.after(b.dispose)
  assert.equal(await a.load(), true); assert.equal(await b.load(), true)
  assert.equal(await a.markEaten('lunch'), true)
  assert.equal(await b.markEaten('lunch'), true)
  assert.equal(s.inserts.length, 1)
  assert.equal(s.rows.filter(row => row.meal === 'Frokost <test>').length, 1)
  assert.equal(b.snapshot().eatenCount, 1)
  assert.equal(b.snapshot().remaining.kcal, 1780)
  // Genåbnet står måltidet stadig som spist på begge enheder, uden ny række.
  const igen = open(s, device()); t.after(igen.dispose)
  assert.equal(await igen.load(), true)
  assert.equal(await igen.markEaten('lunch'), true)
  assert.equal(s.inserts.length, 1)
})

test('3223 anden enhed åbnet efter første tryk: rækken genbruges og tælles kun én gang', async t => {
  const s = server(), a = open(s, device())
  t.after(a.dispose)
  assert.equal(await a.load(), true); assert.equal(await a.markEaten('lunch'), true)
  const bStorage = device(), b = open(s, bStorage); t.after(b.dispose)
  assert.equal(await b.load(), true)
  assert.equal(await b.markEaten('lunch'), true)
  assert.equal(s.inserts.length, 1)
  assert.equal(b.snapshot().eatenCount, 1)
  assert.equal(b.snapshot().remaining.kcal, 1780)
  const igen = open(s, bStorage); t.after(igen.dispose)
  assert.equal(await igen.load(), true)
  assert.equal(igen.snapshot().eatenCount, 1)
  assert.equal(igen.snapshot().remaining.kcal, 1780)
})

test('3223 kapløb: begge læser før nogen indsætter; den andens 23505 bekræfter rækken uden en ny', async t => {
  const s = server(), a = open(s, device())
  let stale = 2
  const b = createTrackedAthleteDay({ enabled: true, athleteId, date, storage: device(), loadPlan: async () => source().plan,
    contracts: { ...s.contracts, async load(id, day) { return stale-- > 0 ? [] : s.contracts.load(id, day) } } })
  t.after(a.dispose); t.after(b.dispose)
  assert.equal(await a.load(), true); assert.equal(await b.load(), true)
  assert.equal(await a.markEaten('lunch'), true)
  assert.equal(await b.markEaten('lunch'), true)
  assert.equal(s.inserts.length, 1)
  assert.equal(s.rows.length, 1)
  assert.equal(b.snapshot().eatenCount, 1)
})

test('3223 vagtprøve: én enhed indsætter stadig planmåltidet præcis én gang', async t => {
  const s = server(), a = open(s, device())
  t.after(a.dispose)
  assert.equal(await a.load(), true)
  assert.equal(await a.markEaten('lunch'), true)
  assert.equal(await a.markEaten('lunch'), false)
  assert.equal(s.inserts.length, 1)
  assert.equal(a.snapshot().remaining.kcal, 1780)
})
