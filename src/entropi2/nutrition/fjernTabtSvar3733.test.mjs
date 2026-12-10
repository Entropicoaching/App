import test from 'node:test'
import assert from 'node:assert/strict'
import { createNutritionController } from './controller.mjs'

// 3733: Fjern landede på serveren, men svaret gik tabt. Dagen skal hentes igen, så
// visningen viser den rigtige tilstand i stedet for "blev ikke fjernet" og en række,
// der tælles i dagens sum.
const A = 'atlet-syntetisk-3733'
const date = '2026-12-09'
const row = (id, meal) => ({ id, athlete_id: A, date, meal, kcal: 300, protein: 20, carb: 30, fat: 10, created_at: date + 'T08:00:00Z' })

function setup({ landed }) {
  const server = [row('maaltid-3733-a', 'Syntetisk havregryn'), row('maaltid-3733-b', 'Syntetisk skyr')]
  let loads = 0
  const contracts = {
    async load() { loads++; return server.map(r => ({ ...r })) },
    async remove(r) {
      if (landed) server.splice(server.findIndex(x => x.id === r.id), 1)
      return false // svaret tabt eller afvist: kontrakten melder ikke bekræftet
    },
  }
  const store = new Map()
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }
  const c = createNutritionController({ enabled: true, athlete: { id: A }, date, storage, contracts })
  return { c, loads: () => loads }
}

test('3733: tabt svar paa Fjern henter dagen igen og viser raekken som fjernet', async () => {
  const { c, loads } = setup({ landed: true })
  await c.load()
  assert.equal(c.snapshot().logs.length, 2)
  const before = loads()
  assert.equal(await c.remove('maaltid-3733-a', 'fjern-3733-1', true), true)
  assert.equal(loads(), before + 1)
  const s = c.snapshot()
  assert.equal(s.logs.length, 1)
  assert.equal(s.logs[0].id, 'maaltid-3733-b')
  assert.match(s.message, /fjernet/)
  assert.doesNotMatch(s.message, /ikke fjernet/)
})

test('3733: ægte fejl paa Fjern beholder raekken og siger blev ikke fjernet', async () => {
  const { c } = setup({ landed: false })
  await c.load()
  assert.equal(await c.remove('maaltid-3733-a', 'fjern-3733-2', true), false)
  const s = c.snapshot()
  assert.equal(s.logs.length, 2)
  assert.match(s.message, /ikke fjernet/)
})
