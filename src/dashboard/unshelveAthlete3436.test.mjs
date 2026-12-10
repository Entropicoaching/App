import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
// Henter den rigtige unshelveAthlete-funktion ud af ForsideView.jsx og koerer den mod en syntetisk database.
const src = readFileSync(new URL('./ForsideView.jsx', import.meta.url), 'utf8')
const start = src.indexOf('const unshelveAthlete = async')
const end = src.indexOf('return true', start)
assert.ok(start > 0 && end > start, 'unshelveAthlete findes i ForsideView.jsx')
const code = src.slice(start, src.indexOf('}', src.indexOf('return true', start)) + 1).replace(/^const unshelveAthlete =/, 'return')
const make = (supabase, setHiddenAthleteIds, alerts) => new Function('supabase', 'setHiddenAthleteIds', 'globalThis', code)(supabase, setHiddenAthleteIds, { alert: m => alerts.push(m) })
const db = fn => ({ from: () => ({ update: () => ({ eq: fn }) }) })
async function run(eq) {
  let ids = new Set(['a', 'b']); const alerts = []
  const ok = await make(db(eq), fn => { ids = fn(ids) }, alerts)({ stopPropagation() {} }, 'a')
  return { ok, ids, alerts }
}
test('succes fjerner id og melder ingen fejl', async () => {
  const r = await run(async () => ({ error: null }))
  assert.equal(r.ok, true); assert.deepEqual([...r.ids], ['b']); assert.equal(r.alerts.length, 0)
})
test('fejl fra skrivningen beholder atleten skjult og viser fejl', async () => {
  const r = await run(async () => ({ error: { message: 'rls' } }))
  assert.equal(r.ok, false); assert.deepEqual([...r.ids].sort(), ['a', 'b']); assert.equal(r.alerts.length, 1)
})
test('kast fra netvaerk beholder atleten skjult og viser fejl', async () => {
  const r = await run(async () => { throw new Error('net') })
  assert.equal(r.ok, false); assert.deepEqual([...r.ids].sort(), ['a', 'b']); assert.equal(r.alerts.length, 1)
})
