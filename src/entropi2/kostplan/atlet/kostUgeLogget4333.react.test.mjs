// 4333 (overdragelsen 14. til 15. dec.: "Kost testugen: vejning, kcal, Ugen, indkøb skal virke hver dag"). Testugen viste,
// at Ugen aldrig viste en tidligere dag som logget: i går stod som "Plan" med planens tal, selv om dagen var logget.
// Nu står ugens tidligere dage med log som Spist med det loggede, og dagknappen har ✓ og "logget". Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { UgeOverblikView } from './UgeOverblik.mjs'
import { ugeDatoer, bygUge, loggetPrDag, readLogget, readLoggetEnGang } from './ugeOverblikModel.mjs'
import { all, propsOf, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const food = (id, name, grams, kcal100, protein100) => ({ id, name, grams, kcal100, protein100, carb100: 10, fat100: 5 })
const dag = d => ({ date: d, targets: { kcal: 2000, protein: 160 }, meals: [
  { id: d + 'm', name: 'Morgenmad', foods: [food('a', 'Skyr', 200, 60, 11)] },
  { id: d + 'f', name: 'Frokost', foods: [food('c', 'Rugbrød', 100, 210, 6)] }] })
const today = '2026-12-17'
const uge = ugeDatoer(today).map(dag)
const raekker = [
  { date: '2026-12-14', kcal: 478, protein: 30 }, { date: '2026-12-14', kcal: 434, protein: 41 },
  { date: '2026-12-16', kcal: 500, protein: 20 },
  { date: '2026-12-17', kcal: 999, protein: 99 }, { date: '2026-12-10', kcal: 700, protein: 50 }]

async function mount(t, el) {
  const dom = hostFixture(), root = createRoot(dom.host)
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => { root.render(el); await tick() })
  return dom
}
const dage = host => all(host, 'button').filter(n => n.getAttribute('data-uge-dag') !== null)
const sum = host => all(host, 'div').find(n => n.getAttribute('data-dag-sum') !== null)

test('4333: loggetPrDag summerer ugens tidligere dage; i dag og andre uger tæller ikke', () => {
  const m = loggetPrDag(raekker, today)
  assert.deepEqual([...m.keys()].sort(), ['2026-12-14', '2026-12-16'])
  assert.deepEqual(m.get('2026-12-14'), { kcal: 912, protein: 71 })
  assert.deepEqual(loggetPrDag([{ date: '2026-12-15', kcal: null, protein: 10 }], today).get('2026-12-15'), { kcal: null, protein: 10 })
})

test('4333: readLogget læser atletens egne rækker for ugens tidligere dage; fejl giver null', async () => {
  const kald = []
  const client = { from: tabel => { const q = { tabel }; kald.push(q)
    const b = { select: s => (q.select = s, b), eq: (k, v) => (q[k] = v, b), gte: (k, v) => (q.fra = v, b), lte: (k, v) => (q.til = v, b),
      limit: () => Promise.resolve({ data: raekker.filter(r => r.date >= q.fra && r.date <= q.til), error: null }) }
    return b } }
  const m = await readLogget({ client, athleteId: 'atlet-x', today })
  assert.equal(kald[0].tabel, 'meal_logs'); assert.equal(kald[0].athlete_id, 'atlet-x')
  assert.deepEqual([kald[0].fra, kald[0].til], ['2026-12-14', '2026-12-16'])
  assert.deepEqual(m.get('2026-12-14'), { kcal: 912, protein: 71 })
  const fejl = { from: () => { const b = { select: () => b, eq: () => b, gte: () => b, lte: () => b, limit: async () => ({ data: null, error: { message: 'x' } }) }; return b } }
  assert.equal(await readLogget({ client: fejl, athleteId: 'atlet-x', today }), null)
  assert.equal(await readLogget({ client, athleteId: 'atlet-x', today: '2026-12-14' }), null, 'mandag har ingen tidligere dage')
})

test('4333: Ugen monteret igen (bladre i plandatoer og tilbage) læser ikke kostloggen igen, heller ikke efter en fejl', async () => {
  let laest = 0
  const klient = fejl => ({ from: () => { laest++; const b = { select: () => b, eq: () => b, gte: () => b, lte: () => b,
    limit: async () => (fejl ? { data: null, error: { message: 'x' } } : { data: raekker, error: null }) }; return b } })
  const god = klient(false), daarlig = klient(true)
  const a = await readLoggetEnGang({ client: god, athleteId: 'atlet-x', today })
  const b = await readLoggetEnGang({ client: god, athleteId: 'atlet-x', today })
  assert.equal(laest, 1); assert.equal(a, b); assert.deepEqual(a.get('2026-12-14'), { kcal: 912, protein: 71 })
  assert.equal(await readLoggetEnGang({ client: daarlig, athleteId: 'atlet-x', today }), null)
  assert.equal(await readLoggetEnGang({ client: daarlig, athleteId: 'atlet-x', today }), null)
  assert.equal(laest, 2, 'en fejl læses ikke igen samme dag')
  await readLoggetEnGang({ client: god, athleteId: 'atlet-x', today: '2026-12-18' })
  assert.equal(laest, 3, 'en ny dag læses')
})

test('4333: i går står i Ugen som logget med det loggede, ikke som planen', async t => {
  const ui = await mount(t, h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, logget: loggetPrDag(raekker, today), hour: 9 }))
  const knapper = dage(ui.host)
  assert.deepEqual(knapper.map(n => n.getAttribute('data-logget') !== null), [true, false, true, false, false, false, false])
  assert.match(knapper[0].getAttribute('aria-label'), /, logget$/)
  assert.ok(knapper[0].textContent.includes('✓'))
  await act(async () => { await propsOf(knapper[0]).onClick(); await tick() })
  assert.equal(sum(ui.host).getAttribute('data-dag-sum'), 'spist')
  assert.match(sum(ui.host).textContent, /Spist/)
  assert.match(sum(ui.host).textContent, /912/)
  // En dag uden log står stadig som planen.
  await act(async () => { await propsOf(dage(ui.host)[1]).onClick(); await tick() })
  assert.equal(sum(ui.host).getAttribute('data-dag-sum'), 'plan')
})

test('4333: uden logget (coachens portal, ældre kaldere) er Ugen som før', async t => {
  const ui = await mount(t, h(UgeOverblikView, { dage: true, raekker: bygUge(uge), today, hour: 9 }))
  assert.equal(dage(ui.host).filter(n => n.getAttribute('data-logget') !== null).length, 0)
  await act(async () => { await propsOf(dage(ui.host)[0]).onClick(); await tick() })
  assert.equal(sum(ui.host).getAttribute('data-dag-sum'), 'plan')
})
