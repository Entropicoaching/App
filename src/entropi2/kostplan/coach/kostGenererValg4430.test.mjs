// Ordre 4430 (Marc 18. dec.: atleten skal "selv vælge fx mellem 2 til 3 måltider"): coachens Generér laver 2 til 3 retter
// pr. måltid, coachen kan fjerne en ret eller låse et måltid til én ret, og afsendelsen gemmer retterne i
// kost_valg_v1_alternativer (20261218220000_kost_valg_4423.sql). Uden tabellen sendes dagen som i dag. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { openPortalPlan } from './portalModel.mjs'
import { memoryStorage } from './portal.fixture.mjs'
import { generateCoachGrams, profileCalculation } from './gramPlan.mjs'
import { calculateNutrition } from '../beregning.mjs'
import { forslagSkabelon } from './PortalPlan.mjs'
import { catalogFoods } from './model.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import { syntheticTables } from './activation.fixture.mjs'
import { createPlanAdapter, activationSnapshot, alternativRaekker } from '../planAdapter.mjs'
import { coachPlanView } from './view.mjs'
import { indkoebAfVaelg } from '../atlet/vaelgModel4424.mjs'

const date = '2026-12-21'
const athlete = { id: 'synthetic-adult-4430', age: 30, bodyweight: 80, goal: 'maintain', kcal_target: 9999, protein_target: 999 }
const skabelon = () => forslagSkabelon([[{ foodId: '' }], [{ foodId: '' }], [{ foodId: '' }]], 4, true)
const aaben = (lager = memoryStorage()) => openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete, date, storage: () => lager, today: '2026-12-19' }).controller
const kort = meal => meal.items.map(item => `${item.food.name} ${item.grams}`).join(', ')

test('4430: Generér i coachens kostplan laver 2 til 3 retter pr. måltid; editorens måltider er Generérs som før', () => {
  const c = aaben()
  assert.equal(c.generate(skabelon(), { holdAntal: true }), true)
  const s = c.snapshot()
  const targets = calculateNutrition({ date, adult: true, weightKg: 80, goal: 'maintain' }).targets
  assert.ok(profileCalculation(athlete, date))
  const ventet = generateCoachGrams(skabelon(), s.planTargets ?? targets, catalogFoods(FOODS), { holdAntal: true })
  assert.deepEqual(s.meals.map(kort), ventet.meals.map(kort))
  assert.equal(s.valg.length, s.meals.length)
  for (const [j, extra] of s.valg.entries()) {
    assert.ok(extra.length >= 1 && extra.length <= 2, `${s.meals[j].name}: ${extra.length + 1} retter`)
    for (const ret of extra) assert.notEqual(kort(ret), kort(s.meals[j]))
  }
})

test('4430: coachen fjerner en ret eller låser et måltid til én ret før afsendelse', () => {
  const c = aaben(); c.generate(skabelon(), { holdAntal: true })
  const foer = c.snapshot(), j = foer.valg.findIndex(extra => extra.length === 2)
  assert.ok(j >= 0)
  assert.equal(c.fjernRet(j, 2), true)
  assert.deepEqual(c.snapshot().valg[j].map(kort), [kort(foer.valg[j][0])])
  assert.deepEqual(c.snapshot().meals[j].items.map(i => i.grams), foer.meals[j].items.map(i => i.grams))
  // Ret 1 (editorens måltid) fjernes: næste ret rykker op i editoren.
  assert.equal(c.fjernRet(j, 0), true)
  assert.equal(kort(c.snapshot().meals[j]), kort(foer.valg[j][0])); assert.deepEqual(c.snapshot().valg[j], [])
  assert.equal(c.fjernRet(j, 0), false)
  const k = foer.valg.findIndex((extra, i) => i !== j && extra.length >= 1)
  assert.equal(c.laasRet(k, 1), true)
  assert.equal(kort(c.snapshot().meals[k]), kort(foer.valg[k][0])); assert.deepEqual(c.snapshot().valg[k], [])
  assert.equal(c.laasRet(k, 0), false); assert.equal(c.laasRet(99, 0), false); assert.equal(c.fjernRet(k, -1), false)
})

test('4430: visningen viser retterne med Fjern og Kun denne ret ved 390 px-knapper', () => {
  const c = aaben(); c.generate(skabelon(), { holdAntal: true })
  const kald = []
  const h = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity).filter(x => x !== false && x != null) })
  const tree = coachPlanView(h, c.snapshot(), { ...c, fjernRet: (...a) => kald.push(['fjern', ...a]), laasRet: (...a) => kald.push(['laas', ...a]) })
  const alle = []; const gaa = n => { if (n && typeof n === 'object') { alle.push(n); n.children?.forEach(gaa) } }; gaa(tree)
  const tekst = n => typeof n === 'string' || typeof n === 'number' ? String(n) : (n.children ?? []).map(tekst).join('')
  const bokse = alle.filter(n => n.props['data-valg-retter'])
  assert.equal(bokse.length, c.snapshot().valg.filter(e => e.length).length)
  assert.match(tekst(bokse[0]), /Atleten vælger mellem [23] retter/)
  const knap = alle.find(n => n.type === 'button' && /^Fjern ret 2 i /.test(n.props['aria-label']))
  knap.props.onClick(); assert.deepEqual(kald[0].slice(0, 1), ['fjern'])
  alle.find(n => n.type === 'button' && /^Kun ret 1 i /.test(n.props['aria-label'])).props.onClick()
  assert.equal(kald[1][0], 'laas')
})

test('4430: afsendelsen sender retterne med; uden valg sendes intet ekstra', async () => {
  const c = aaben(); c.generate(skabelon(), { holdAntal: true })
  const sendt = []
  const adapter = { check: async () => ({ state: 'ready', active: null }),
    activate: async plan => { sendt.push(structuredClone(plan)); return { ok: true, athleteId: athlete.id, date,
      planId: '44300000-0000-4000-8000-000000000001', versionId: '44300000-0000-4000-8000-000000000002', valg: 'gemt' } } }
  c.setActivationAdapter(adapter); await c.checkActivation(); assert.equal(await c.save(), true)
  assert.equal(await c.activate(), true)
  const s = c.snapshot()
  assert.equal(s.message, 'Planen er aktiveret for atleten. Atleten kan vælge mellem retterne.')
  assert.equal(sendt[0].alternativer.length, s.meals.length)
  sendt[0].alternativer.forEach((retter, j) => { assert.equal(kort(retter[0]), kort(s.meals[j])); assert.equal(retter.length, s.valg[j].length + 1) })
  // Låst overalt: ingen alternativer i afsendelsen.
  const d = aaben(); d.generate(skabelon(), { holdAntal: true })
  d.snapshot().valg.forEach((extra, j) => { if (extra.length) d.laasRet(j, 0) })
  d.setActivationAdapter(adapter); await d.checkActivation(); await d.save(); await d.activate()
  assert.equal(Object.hasOwn(sendt[1], 'alternativer'), false)
})

// Planen, som controlleren sender, med retter til planAdapter.
function sendtPlan() {
  const c = aaben(); c.generate(skabelon(), { holdAntal: true })
  const s = c.snapshot()
  return { athleteId: '44300000-0000-4000-8000-0000000000a1', date, goal: 'maintain', intensity: 10, meals: s.meals,
    alternativer: s.meals.map((meal, j) => [meal, ...s.valg[j]]) }
}
function medAlternativer(options = {}) {
  const base = syntheticTables(), alternativer = [], raekkefoelge = []
  const client = { from(table) {
    if (table !== 'kost_valg_v1_alternativer') {
      const q = base.client.from(table), insert = q.insert
      q.insert = payload => { raekkefoelge.push(table); return insert(payload) }
      return q
    }
    let rows = null
    const q = {
      select() { return q }, eq(k, v) { q.filter = [k, v]; return q }, limit() { return q },
      insert(payload) { rows = payload; return q },
      then(ok, bad) {
        return Promise.resolve().then(() => {
          if (options.missing) return { data: null, error: { code: '42P01' } }
          if (rows) {
            if (options.insertError) return { data: null, error: { code: '42501' } }
            raekkefoelge.push(table)
            // RLS: coachen skriver kun, mens planen er et forslag.
            const plan = base.data.kostplan_v1_plans.find(p => base.data.kostplan_v1_versions.some(v => v.plan_id === p.id && v.id === rows[0].version_id))
            assert.equal(plan.status, 'forslag')
            alternativer.push(...structuredClone(rows)); return { data: null, error: null }
          }
          return { data: alternativer.filter(a => a[q.filter[0]] === q.filter[1]), error: null }
        }).then(ok, bad)
      },
    }
    return q
  } }
  return { ...base, client, alternativer, raekkefoelge }
}

test('4430: planAdapter skriver retterne efter versionen og før godkendelsen; ret 0 er versionens måltid', async () => {
  const plan = sendtPlan(), f = medAlternativer()
  const adapter = createPlanAdapter({ enabled: true, client: f.client, athleteId: plan.athleteId, date })
  const kvittering = await adapter.activate(plan)
  assert.equal(kvittering.ok, true); assert.equal(kvittering.valg, 'gemt')
  assert.deepEqual(f.raekkefoelge, ['kostplan_v1_plans', 'kostplan_v1_versions', 'kost_valg_v1_alternativer', 'kostplan_v1_approvals'])
  const version = f.data.kostplan_v1_versions[0]
  assert.equal(f.alternativer.length, plan.alternativer.reduce((n, r) => n + (r.length >= 2 ? Math.min(3, r.length) : 0), 0))
  for (const a of f.alternativer) {
    assert.equal(a.version_id, version.id); assert.equal(a.dagtype, 0) // mandag
    if (a.alternativ_nr === 0) assert.deepEqual(a.meal, version.meals[a.maaltid_nr])
  }
  assert.deepEqual(f.alternativer.filter(a => a.alternativ_nr === 1).map(a => a.meal), alternativRaekker(plan, version.id).filter(a => a.alternativ_nr === 1).map(a => a.meal))
  // Indkøbet: uden valg første ret; med valg den valgte ret.
  const dage = [{ date, versionId: version.id, meals: version.meals }]
  const j = f.alternativer.find(a => a.alternativ_nr === 1).maaltid_nr
  const navne = liste => liste.map(v => v.name).sort()
  const foerste = navne(indkoebAfVaelg(dage, f.alternativer, []))
  const ret0 = activationSnapshot({ ...plan, meals: [plan.meals[j]] }).meals[0], ret1 = f.alternativer.find(a => a.maaltid_nr === j && a.alternativ_nr === 1).meal
  for (const p of ret0.portions) assert.ok(foerste.includes(p.food.name))
  const valgt = navne(indkoebAfVaelg(dage, f.alternativer, [{ version_id: version.id, maaltid_nr: j, alternativ_nr: 1 }]))
  for (const p of ret1.portions) assert.ok(valgt.includes(p.food.name), p.food.name)
  assert.notDeepEqual(valgt, foerste)
})

test('4430: uden tabellen (prod før migrationen) eller ved fejl sendes dagen som i dag uden fejl', async () => {
  for (const [opt, ventet] of [[{ missing: true }, 'uden-tabel'], [{ insertError: true }, 'fejl']]) {
    const plan = sendtPlan(), f = medAlternativer(opt)
    const kvittering = await createPlanAdapter({ enabled: true, client: f.client, athleteId: plan.athleteId, date }).activate(plan)
    assert.equal(kvittering.ok, true); assert.equal(kvittering.valg, ventet)
    assert.equal(f.data.kostplan_v1_plans[0].status, 'godkendt'); assert.equal(f.alternativer.length, 0)
    assert.deepEqual(f.data.kostplan_v1_versions[0].meals, activationSnapshot(plan).meals)
  }
  // Uden retter røres tabellen ikke.
  const plan = sendtPlan(); delete plan.alternativer
  const f = medAlternativer({ missing: true })
  const kvittering = await createPlanAdapter({ enabled: true, client: f.client, athleteId: plan.athleteId, date }).activate(plan)
  assert.equal(kvittering.ok, true); assert.equal(Object.hasOwn(kvittering, 'valg'), false)
  assert.equal(f.raekkefoelge.includes('kost_valg_v1_alternativer'), false)
})
