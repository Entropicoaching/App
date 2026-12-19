// Ordre 4489 (Marc 18. dec.: retterne skal følge med til indkøb, og kosten skal være nem; fund fra 4485).
// Atleten har handlet hele listen og vælger så en anden ret. Varer, der stadig er på listen i samme eller mindre mængde,
// beholder købt-markeringen; nye varer og øget mængde står som ikke købt; varer, der forsvinder, er væk.
// Syntetiske data. Ægte controller, markeringer og skærm; kun valg-tabellerne er stubbet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h, StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createPlanSnapshot } from '../planSnapshot.mjs'
import { createApprovedShopping } from './approvedShoppingController.mjs'
import ApprovedPlanShopping from './ApprovedPlanShopping.mjs'
import { shoppingFixture, athleteId, dates, today, tableNames, uuid, mealNames, food } from './approvedShopping.fixture.mjs'
import { all, tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

const AFTEN = mealNames.indexOf('Aftensmad')
const linser = food('synthetic:lentils', 'Linser', 'kogte'), ris = food('synthetic:rice', 'Ris', 'tørre')
const laks = food('synthetic:laks', 'Laks', 'rå'), kylling = food('synthetic:kylling', 'Kylling', 'rå')
// Coachens ret A til aften er laks. Ret B er kylling med ekstra linser, så linsebehovet stiger; risen er uændret.
const aftensret = (name, i, b) => ({ name, portions: b
  ? [{ grams: 150 + 10 * i, food: kylling }, { grams: 40, food: linser }]
  : [{ grams: 150 + 10 * i, food: laks }] })
const uge = (i, b) => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: mealNames.map((name, k) => k === AFTEN
  ? aftensret(name, i, b) : { name, portions: [{ grams: 10 + k, food: linser }, { grams: 20 + 2 * k, food: ris }] }) })
const versionId = i => uuid(70010 + i)

function opsaet() {
  const f = shoppingFixture()
  f.data[tableNames[1]].forEach((row, i) => Object.assign(row, structuredClone(uge(i, false))))
  const alternativer = dates.flatMap((_, i) => [false, true].map((b, k) => ({ version_id: versionId(i), dagtype: 0,
    maaltid_nr: AFTEN, alternativ_nr: k, meal: structuredClone(uge(i, b).meals[AFTEN]) })))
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
async function indkoeb(t, o) {
  const c = createApprovedShopping({ enabled: true, client: o.client, athleteId, today, storage: o.storage })
  t.after(c.dispose)
  await c.choose(dates)
  await c.load()
  const s = c.snapshot()
  assert.equal(s.complete, true, 'listen er komplet')
  return { c, s }
}
const vare = (s, id) => s.result.items.findIndex(item => item.foodId === id)
const koebt = (s, id) => s.purchases.bought.includes(vare(s, id))

test('4489: nyt valg beholder købt på fælles varer; ny vare og større mængde står som ikke købt', async t => {
  const o = opsaet()
  const { c, s } = await indkoeb(t, o)
  assert.ok(c.markBoughtMany(s.result.items.map((_, i) => i), true))
  dates.forEach((_, i) => o.vaelg(i, 1))
  const { s: efter } = await indkoeb(t, o)
  const gram = (x, id) => Number(x.result.items[vare(x, id)].grams)
  assert.equal(gram(efter, 'synthetic:rice'), gram(s, 'synthetic:rice'), 'risen er uændret')
  assert.ok(gram(efter, 'synthetic:lentils') > gram(s, 'synthetic:lentils'), 'linsebehovet stiger')
  assert.equal(vare(efter, 'synthetic:laks'), -1, 'laksen er væk fra listen')
  assert.ok(koebt(efter, 'synthetic:rice'), 'fælles vare i samme mængde beholder markeringen')
  assert.ok(!koebt(efter, 'synthetic:kylling'), 'ny vare er ikke købt')
  assert.ok(!koebt(efter, 'synthetic:lentils'), 'større mængde er ikke købt')
  assert.equal(efter.purchases.bought.length, 1, 'kun risen er købt')

  // Skærmen: risen ligger i kurven; kylling og linser mangler.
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
  const iKurven = all(varer, '[data-i-kurven]')[0]?.textContent ?? ''
  assert.match(iKurven, /Ris/, 'risen ligger i kurven')
  assert.doesNotMatch(iKurven, /Kylling|Linser|Laks/)
  const status = all(varer, 'p').find(p => p.getAttribute('role') === 'status').textContent
  assert.match(status, /Mangler at købe: 2 af 3 varer/, status)
})

test('4489: samme valg igen og et valg tilbage til A ændrer ikke risens markering', async t => {
  const o = opsaet()
  const { c, s } = await indkoeb(t, o)
  c.markBoughtMany([vare(s, 'synthetic:rice'), vare(s, 'synthetic:laks')], true)
  o.vaelg(0, 1)
  const { s: b } = await indkoeb(t, o)
  assert.ok(koebt(b, 'synthetic:rice') && koebt(b, 'synthetic:laks'), 'laksen bruges stadig to dage, i mindre mængde')
  assert.ok(!koebt(b, 'synthetic:kylling'))
  o.vaelg(0, 0)
  const { s: a } = await indkoeb(t, o)
  assert.ok(koebt(a, 'synthetic:rice'), 'risen er stadig købt')
  assert.ok(koebt(a, 'synthetic:laks'), 'tilbage til den oprindelige liste: laksen var købt i fuld mængde')
})
