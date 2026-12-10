import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount, text } from './reactFixture.mjs'
import { kostlogTekst } from './nutritionWeek.mjs'

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === new URL('./KostMaal.mjs', import.meta.url).href)
    return { url: new URL('./reactFixture.mjs', import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { default: KostMaal } = await import('./KostMaal.mjs')
const today = '2026-11-02'
const row = (i, date) => ({ id: `s${i}`, athlete_id: 'synthetic-t', date, meal: 'Havregryn', kcal: 500, protein: 20 })
const fixture = (dates, targets = true) => ({ enabled: true, today,
  athlete: targets ? { id: 'synthetic-t', kcal_target: 2400, protein_target: 160 } : { id: 'synthetic-t' },
  session: { user: { id: 'synthetic-coach' } },
  readContext: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-t'] },
  coachNutrition: { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-t'], from: '2026-10-27',
    through: today, state: 'ready', complete: true, targets: [], rows: dates.map((d, i) => row(i, d)) } })
const out = p => text(mount(KostMaal, p).render())
const count = (s, part) => s.split(part).length - 1

test('seneste kostlog: i dag, i går og for N dage siden', () => {
  assert.equal(kostlogTekst('2026-11-02', today), 'Seneste kostlog: i dag')
  assert.equal(kostlogTekst('2026-11-01', today), 'Seneste kostlog: i går')
  assert.equal(kostlogTekst('2026-10-24', today), 'Seneste kostlog: for 9 dage siden')
  assert.equal(kostlogTekst(null, today), 'Ingen kostlog endnu')
})

test('linjen står én gang ved 1 og 2 loggede dage uden kostmål', () => {
  for (const [dates, expected] of [[['2026-11-02'], 'i dag'], [['2026-10-31', '2026-10-30'], 'for 2 dage siden']]) {
    const s = out(fixture(dates, false))
    assert.equal(count(s, 'Seneste kostlog'), 1)
    assert.ok(s.includes(`Seneste kostlog: ${expected}`))
    // 3393: snittet vises fra 2 loggede dage, samme tærskel som weekText.
    if (dates.length === 1) assert.doesNotMatch(s, /Seneste 7 dage: gns\./)
    else assert.match(s, /Seneste 7 dage: gns\./)
  }
})

test('linjen står én gang sammen med ugesnit, og i går vises', () => {
  const s = out(fixture(['2026-11-01', '2026-10-31', '2026-10-30']))
  assert.equal(count(s, 'Seneste kostlog'), 1)
  assert.ok(s.includes('Seneste kostlog: i går'))
  assert.match(s, /Seneste 7 dage: gns\./)
})

test('ingen log giver Ingen kostlog endnu, én gang', () => {
  const s = out(fixture([], false))
  assert.equal(count(s, 'Ingen kostlog endnu'), 1)
  assert.doesNotMatch(s, /Seneste kostlog/)
})

// Ordre 2695: ny klient, der sidst loggede før 7-dagesvinduet.
const { readCoachNutrition } = await import('../coachNutritionRead.mjs')
// Lille falsk klient: vinduet (gte/lte/range) og det ekstra kald (eq/lt/order/limit) logges hver for sig.
function client(windowRows, older, fail = false) {
  const calls = []
  const from = table => {
    const q = { table, ops: [] }
    const chain = new Proxy({}, { get: (_, op) => op === 'then' ? undefined : (...args) => {
      q.ops.push([op, ...args])
      if (op === 'range') { calls.push(q); return Promise.resolve({ data: args[0] === 0 ? (table === 'meal_logs' ? windowRows : []) : [], error: null }) }
      if (op === 'limit') { calls.push(q); return Promise.resolve(fail ? { data: null, error: { message: 'nede' } } : { data: older ? [{ date: older }] : [], error: null }) }
      return chain
    } })
    return chain
  }
  return { client: { from }, calls }
}
const ctx = { coachId: 'synthetic-coach', day: today, athleteIds: ['synthetic-t'] }
const view = batch => out({ ...fixture([], false), coachNutrition: batch })

test('2695: aldrig logget giver Ingen kostlog endnu', async () => {
  const db = client([], null), batch = await readCoachNutrition(db.client, ctx)
  assert.equal(batch.lastBefore, undefined)
  assert.equal(db.calls.filter(c => c.ops.some(([op]) => op === 'limit')).length, 1)
  assert.equal(count(view(batch), 'Ingen kostlog endnu'), 1)
  assert.equal(kostlogTekst(null, today, null), 'Ingen kostlog endnu')
})

test('2695: sidste log for 8 dage siden giver datoen', async () => {
  const db = client([], '2026-10-25'), batch = await readCoachNutrition(db.client, ctx)
  assert.deepEqual(batch.lastBefore, { 'synthetic-t': '2026-10-25' })
  const extra = db.calls.find(c => c.ops.some(([op]) => op === 'limit'))
  assert.deepEqual(extra.ops, [['select', 'date'], ['eq', 'athlete_id', 'synthetic-t'], ['lt', 'date', '2026-10-27'],
    ['order', 'date', { ascending: false }], ['limit', 1]])
  const s = view(batch)
  assert.equal(count(s, 'Ingen kostlog de seneste 7 dage (sidst 25/10)'), 1)
  assert.doesNotMatch(s, /Ingen kostlog endnu|Seneste kostlog/)
  assert.equal(kostlogTekst(null, today, '2026-10-25'), 'Ingen kostlog de seneste 7 dage (sidst 25/10)')
})

test('3739: fejl i det ekstra kald giver fejllinje, ikke Ingen kostlog endnu', async () => {
  const db = client([], '2026-10-25', true), batch = await readCoachNutrition(db.client, ctx)
  assert.equal(batch.state, 'error'); assert.equal(batch.complete, false)
  const s = view(batch)
  assert.match(s, /Prøv igen/); assert.doesNotMatch(s, /Ingen kostlog endnu/)
})

test('2695: med log i vinduet sker intet ekstra kald', async () => {
  const db = client([row(0, '2026-11-01')], '2026-10-25'), batch = await readCoachNutrition(db.client, ctx)
  assert.equal(db.calls.filter(c => c.ops.some(([op]) => op === 'limit')).length, 0)
  assert.equal(batch.lastBefore, undefined)
  assert.ok(view(batch).includes('Seneste kostlog: i går'))
})
