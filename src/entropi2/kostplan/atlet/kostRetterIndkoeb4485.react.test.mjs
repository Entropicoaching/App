// Ordre 4485 (Marc 18. dec. kl. 20:41: kosten "kommer med retter som der ikke er handlet ind til"; kl. 21:10: valg før indkøb).
// Atleten vælger ret B i stedet for coachens ret A. Indkøbet, Kost i dag og købt-markeringerne skal følge valget.
// Syntetiske data. Ægte controller, planlæser, markeringer og skærm; kun valg-tabellerne er stubbet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createPlanSnapshot } from '../planSnapshot.mjs'
import { createPlanAdapter } from '../planAdapter.mjs'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import ApprovedPlanShopping from './ApprovedPlanShopping.mjs'
import { shoppingFixture, athleteId, dates, today, tableNames, uuid, mealNames, food } from './approvedShopping.fixture.mjs'
import { all, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const AFTEN = mealNames.indexOf('Aftensmad')
const linser = food('synthetic:lentils', 'Linser', 'kogte'), ris = food('synthetic:rice', 'Ris', 'tørre')
const laks = food('synthetic:laks', 'Laks', 'rå'), kylling = food('synthetic:kylling', 'Kylling', 'rå')
const ret = (name, f, grams) => ({ name, portions: [{ grams, food: f }] })
// Coachens standard (A) til aften er laks; alternativ B er kylling. Laks og kylling findes ikke i andre måltider.
const uge = (i, aften) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: mealNames.map((name, k) => k === AFTEN
  ? ret(name, aften, 150 + 10 * i) : { name, portions: [{ grams: 10 + k, food: linser }, { grams: 20 + 2 * k, food: ris }] }) })
const versionId = i => uuid(70010 + i)

function opsaet() {
  const f = shoppingFixture()
  f.data[tableNames[1]].forEach((row, i) => Object.assign(row, structuredClone(uge(i, laks))))
  const alternativer = dates.flatMap((_, i) => [laks, kylling].map((ret, k) => ({ version_id: versionId(i), dagtype: 0,
    maaltid_nr: AFTEN, alternativ_nr: k, meal: structuredClone(uge(i, ret).meals[AFTEN]) })))
  const valg = []
  const tabeller = { kost_valg_v1_alternativer: () => alternativer, kost_valg_v1_valg: () => valg }
  const stub = rows => {
    const filtre = [], q = {
      select() { return q }, limit() { return q }, eq(k, v) { filtre.push([k, v]); return q },
      then(ok, fejl) { return Promise.resolve({ data: rows().filter(r => filtre.every(([k, v]) => r[k] === v)), error: null }).then(ok, fejl) },
    }
    return q
  }
  const client = { from: table => tabeller[table] ? stub(tabeller[table]) : f.client.from(table) }
  const vaelg = (i, nr) => { valg.splice(0, valg.length, ...valg.filter(v => v.version_id !== versionId(i)), { version_id: versionId(i), maaltid_nr: AFTEN, alternativ_nr: nr, athlete_id: athleteId }) }
  const mem = new Map(), storage = () => ({ getItem: k => mem.get(k) ?? null, setItem: (k, v) => { mem.set(k, v) } })
  return { f, client, vaelg, storage }
}
const harVare = (s, id) => s.result.items.some(item => item.foodId === id)
async function indkoeb(t, o) {
  const c = createApprovedShopping({ enabled: true, client: o.client, athleteId, today, storage: o.storage })
  t.after(c.dispose)
  await c.choose(dates)
  await c.load()
  const s = c.snapshot()
  assert.equal(s.complete, true, 'listen er komplet')
  return { c, s }
}

test('4485 (a): atleten vælger B i stedet for A; indkøbet har B og ikke A, når A ikke bruges andre dage', async t => {
  const o = opsaet()
  const foer = (await indkoeb(t, o)).s
  assert.ok(harVare(foer, 'synthetic:laks') && !harVare(foer, 'synthetic:kylling'), 'uden valg: coachens ret')
  dates.forEach((_, i) => o.vaelg(i, 1))
  const efter = (await indkoeb(t, o)).s
  assert.ok(harVare(efter, 'synthetic:kylling'), 'B står på listen')
  assert.ok(!harVare(efter, 'synthetic:laks'), 'A står ikke på listen')
  assert.equal(Number(efter.result.items.find(i => i.foodId === 'synthetic:kylling').grams), 150 + 160 + 170)
  // Kun én dag med B: A bruges stadig de andre dage og bliver på listen.
  const delvis = opsaet(); delvis.vaelg(1, 1)
  const blandet = (await indkoeb(t, delvis)).s
  assert.ok(harVare(blandet, 'synthetic:kylling') && harVare(blandet, 'synthetic:laks'))
  assert.equal(Number(blandet.result.items.find(i => i.foodId === 'synthetic:laks').grams), 150 + 170)
})

test('4485 (b): Kost i dag viser atletens valgte ret, ikke coachens standard', async () => {
  const o = opsaet()
  const dag = async () => (await createPlanAdapter({ enabled: true, client: o.client, athleteId, date: dates[0] })
    .loadActive({ requireAvailable: true })).meals[AFTEN].foods.map(f => f.name)
  assert.deepEqual(await dag(), ['Laks'], 'uden valg: coachens standard')
  o.vaelg(0, 1)
  assert.deepEqual(await dag(), ['Kylling'], 'med valg: den valgte ret')
})

test('4485 (c): alt markeret som handlet, så vælger atleten om; de nye varer står som ikke købt', async t => {
  const o = opsaet()
  const { c, s } = await indkoeb(t, o)
  assert.ok(c.markBoughtMany(s.result.items.map((_, i) => i), true))
  assert.equal(c.snapshot().purchases.bought.length, s.result.items.length, 'alt er handlet')
  dates.forEach((_, i) => o.vaelg(i, 1))
  const { s: efter } = await indkoeb(t, o)
  const nyIndex = efter.result.items.findIndex(i => i.foodId === 'synthetic:kylling')
  assert.ok(nyIndex >= 0)
  assert.ok(!efter.purchases.bought.includes(nyIndex), 'kyllingen er ikke købt')

  // Skærmen: Indkøb siger, at der mangler at blive købt, og kyllingen står blandt varerne, der mangler.
  const dom = hostFixture(), root = createRoot(dom.host)
  dom.globals({ localStorage: { getItem: () => null, setItem() {} }, navigator: {} })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await act(async () => {
    root.render(h(StrictMode, null, h(ApprovedPlanShopping, { enabled: true, athleteId, today, client: o.client, storage: o.storage })))
    await tick()
  })
  for (let n = 0; n < 50 && !all(dom.host, '[data-shopping-varer]').length; n++) await act(tick)
  const varer = all(dom.host, '[data-shopping-varer]')[0]
  assert.ok(varer, 'listen er vist')
  const status = all(varer, 'p').find(p => p.getAttribute('role') === 'status').textContent
  const mangler = Number(/Mangler at købe: (\d+) af/.exec(status)?.[1])
  assert.ok(mangler > 0, status)
  const iKurven = all(varer, '[data-i-kurven]')[0]?.textContent ?? ''
  assert.match(varer.textContent.replace(iKurven, ''), /Kylling/, 'kyllingen står som ikke købt')
  assert.doesNotMatch(iKurven, /Kylling/, 'kyllingen ligger ikke i kurven')
})
