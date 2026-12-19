// Ordre 4439 (Marc 18. dec.: kontrol fra coach og skill, variation på dagen for atleten): coachens retter overlever
// den lokale kladde, "Kun denne ret" mister ikke ret 1s gram, og ret 2 og 3 kan rettes i gram. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { openPortalPlan, draftKey } from './portalModel.mjs'
import { memoryStorage } from './portal.fixture.mjs'
import { forslagSkabelon } from './PortalPlan.mjs'
import { coachPlanView } from './view.mjs'
import { alternativRaekker } from '../planAdapter.mjs'

const date = '2026-12-21'
const athlete = { id: 'synthetic-adult-4439', age: 30, bodyweight: 80, goal: 'maintain', kcal_target: 9999, protein_target: 999 }
const skabelon = () => forslagSkabelon([[{ foodId: '' }], [{ foodId: '' }], [{ foodId: '' }]], 4, true)
const aaben = lager => openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete, date, storage: () => lager, today: '2026-12-19' }).controller
const kort = meal => meal.items.map(item => `${item.food.name} ${Number(item.grams)}`).join(', ')
const kvittering = { ok: true, athleteId: athlete.id, date, planId: '44390000-0000-4000-8000-000000000001', versionId: '44390000-0000-4000-8000-000000000002', valg: 'gemt' }
const adapter = sendt => ({ check: async () => ({ state: 'ready', active: null }), activate: async plan => { sendt.push(structuredClone(plan)); return kvittering } })
const toRetter = s => s.valg.findIndex(extra => extra.length === 2)
const nyGram = g => String(Number(g) + 15)

test('4439: retterne, Fjern og Kun denne ret gemmes i kladden og kommer tilbage ved genåbning', async () => {
  const lager = memoryStorage(), c = aaben(lager)
  assert.equal(c.generate(skabelon(), { holdAntal: true }), true)
  const j = toRetter(c.snapshot()), k = c.snapshot().valg.findIndex((extra, i) => i !== j && extra.length >= 1)
  assert.ok(j >= 0 && k >= 0)
  assert.equal(c.fjernRet(j, 2), true); assert.equal(c.laasRet(k, 1), true)
  const foer = c.snapshot()
  assert.equal(await c.save(), true)
  const g = aaben(lager).snapshot()
  assert.equal(g.message, 'Lokal kladde indlæst.')
  assert.deepEqual(g.valg.map(extra => extra.map(kort)), foer.valg.map(extra => extra.map(kort)))
  assert.deepEqual(g.meals.map(kort), foer.meals.map(kort))
  assert.equal(g.dirty, false)
  // Låsen kan fortrydes efter genåbning.
  assert.ok(g.fravalgt?.[k])
})

test('4439: en genåbnet kladde sender retterne med ved Aktivér for atleten', async () => {
  const lager = memoryStorage(), c = aaben(lager)
  c.generate(skabelon(), { holdAntal: true }); await c.save()
  const foer = c.snapshot()
  const g = aaben(lager), sendt = []
  g.setActivationAdapter(adapter(sendt)); await g.checkActivation()
  assert.equal(await g.activate(), true)
  assert.equal(g.snapshot().message, 'Planen er aktiveret for atleten. Atleten kan vælge mellem retterne.')
  assert.equal(sendt[0].alternativer.length, foer.meals.length)
  sendt[0].alternativer.forEach((retter, j) => assert.deepEqual(retter.map(kort), [foer.meals[j], ...foer.valg[j]].map(kort)))
})

test('4439: Kun denne ret beholder den valgte rets gram, og Fortryd giver ret 1s rettede gram tilbage', () => {
  const c = aaben(memoryStorage()); c.generate(skabelon(), { holdAntal: true })
  const j = toRetter(c.snapshot())
  const ret1 = nyGram(c.snapshot().meals[j].items[0].grams), ret2 = nyGram(c.snapshot().valg[j][0].items[0].grams)
  assert.equal(c.editGrams(j, 0, ret1), true)
  assert.equal(c.retGram(j, 1, 0, ret2), true)
  const foer = c.snapshot()
  assert.equal(c.laasRet(j, 1), true)
  assert.equal(String(c.snapshot().meals[j].items[0].grams), ret2)
  assert.deepEqual(c.snapshot().valg[j], [])
  const tree = coachPlanView(h, c.snapshot(), c)
  const knap = alleNoder(tree).find(n => n.type === 'button' && /^Fortryd kun én ret i /.test(n.props['aria-label']))
  assert.ok(knap); knap.props.onClick()
  assert.equal(String(c.snapshot().meals[j].items[0].grams), ret1)
  assert.deepEqual(c.snapshot().valg[j].map(kort), foer.valg[j].map(kort))
  assert.equal(c.fortrydLaas(j), false)
})

test('4439: ret 2 og 3 rettes i gram i editoren, og rettelserne skrives i kost_valg_v1_alternativer', async () => {
  const lager = memoryStorage(), c = aaben(lager); c.generate(skabelon(), { holdAntal: true })
  const j = toRetter(c.snapshot())
  const tree = coachPlanView(h, c.snapshot(), c)
  const felter = alleNoder(tree).filter(n => n.type === 'input' && new RegExp(`^grams-valg-${j}-[12]-`).test(n.props.name))
  assert.equal(felter.length, c.snapshot().valg[j].reduce((n, ret) => n + ret.items.length, 0))
  const ret2 = nyGram(c.snapshot().valg[j][0].items[0].grams), ret3 = nyGram(c.snapshot().valg[j][1].items[0].grams)
  felter.find(n => n.props.name === `grams-valg-${j}-1-0`).props.onChange({ currentTarget: { value: ret2 } })
  felter.find(n => n.props.name === `grams-valg-${j}-2-0`).props.onChange({ currentTarget: { value: ret3 } })
  assert.equal(String(c.snapshot().valg[j][0].items[0].grams), ret2)
  assert.equal(String(c.snapshot().valg[j][1].items[0].grams), ret3)
  // Gram over vareloftet rettes til loftet som i ret 1; ugyldige gram stopper gemning.
  assert.equal(c.retGram(j, 1, 0, '5000'), true); assert.ok(Number(c.snapshot().valg[j][0].items[0].grams) < 5000)
  assert.equal(c.retGram(j, 1, 0, 'abc'), true); assert.equal(await c.save(), false)
  assert.equal(c.retGram(j, 1, 0, ret2), true)
  assert.equal(c.retGram(j, 3, 0, '50'), false); assert.equal(c.retGram(j, 1, 99, '50'), false)
  assert.equal(await c.save(), true)
  const g = aaben(lager), sendt = []
  assert.equal(String(g.snapshot().valg[j][0].items[0].grams), ret2)
  g.setActivationAdapter(adapter(sendt)); await g.checkActivation(); assert.equal(await g.activate(), true)
  const raekker = alternativRaekker(sendt[0], kvittering.versionId)
  const gram = nr => raekker.find(r => r.maaltid_nr === j && r.alternativ_nr === nr).meal.portions[0].grams
  assert.equal(gram(1), Number(ret2)); assert.equal(gram(2), Number(ret3))
})

test('4439: en gammel kladde uden retter eller med ødelagte retter åbner som før uden fejl', async () => {
  const lager = memoryStorage(), c = aaben(lager); c.generate(skabelon(), { holdAntal: true }); await c.save()
  const key = draftKey('synthetic-coach', athlete.id, date), gemt = JSON.parse(lager.getItem(key))
  assert.ok(Array.isArray(gemt.plan.valg))
  const meals = aaben(lager).snapshot().meals.map(kort)
  for (const valg of [undefined, 'x', [[{ items: [{ foodId: 'ukendt', grams: 50 }] }]], gemt.plan.valg.slice(1)]) {
    const plan = { ...gemt.plan, valg }; if (valg === undefined) delete plan.valg
    lager.setItem(key, JSON.stringify({ ...gemt, plan }))
    const r = openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete, date, storage: () => lager, today: '2026-12-19' })
    assert.equal(r.loadError, null); assert.equal(r.restored, true)
    assert.equal(r.controller.snapshot().valg, null); assert.deepEqual(r.controller.snapshot().meals.map(kort), meals)
    const sendt = []
    r.controller.setActivationAdapter(adapter(sendt)); await r.controller.checkActivation(); assert.equal(await r.controller.activate(), true)
    assert.equal(Object.hasOwn(sendt[0], 'alternativer'), false)
  }
  // Kladden med retter holder sig under lagringsgrænsen.
  assert.ok(JSON.stringify(gemt).length < 250000)
})

function h(type, props, ...children) { return { type, props: props ?? {}, children: children.flat(Infinity).filter(x => x !== false && x != null) } }
function alleNoder(tree) { const alle = []; const gaa = n => { if (n && typeof n === 'object') { alle.push(n); n.children?.forEach(gaa) } }; gaa(tree); return alle }
