// Ordre 4447 (Marc 18. dec. kl. 20:41: kosten "kommer med retter som der ikke er handlet ind til"; kl. 21:10: atleten skal
// kunne vælge mellem 2 til 3 retter). Genkontrollen af 4430: ca. 10 % af måltiderne i Generér fik kun én ret, ca. 21 %
// havde en "vil ikke have"-vare, og der var intet loft over ønsker. Prøven kører coachens rigtige Generér (controlleren
// bag kostplan-editoren) med atletens ønsker fra kost_oensker_v1. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { openPortalPlan } from './portalModel.mjs'
import { memoryStorage } from './portal.fixture.mjs'
import { generateCoachGrams } from './gramPlan.mjs'
import { forslagSkabelon } from './PortalPlan.mjs'
import { catalogFoods } from './model.mjs'
import { coachPlanView } from './view.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import * as regler from '../maaltidsRegler.mjs'
import * as valg from '../valg4423.mjs'
import { gemOenske } from '../atlet/vaelgModel4424.mjs'

const IKKE = { ingen: [], kyllingebryst: ['Kyllingebryst'], svinekød: ['Svinekød mørbrad', 'Svinekam', 'Hakket svinekød', 'Skinke mager'],
  mælk: ['Mælk minimælk', 'Mælk letmælk', 'Mælk sødmælk'], 'æg og laks': ['Æg helt', 'Laks fersk'] }
const raekker = vilIkke => vilIkke.map(v => ({ slags: 'vil_ikke', varer: [v], created_at: '2026-12-18T20:00:00Z' }))
const tomme = [[{ foodId: '' }], [{ foodId: '' }], [{ foodId: '' }]]
const kcalAf = meal => meal.items.reduce((s, item) => s + item.food.per100g.kcal * item.grams / 100, 0)

// Ét Generér-tryk i editoren som PortalPlan: uden valgt antal (4431: aften) eller med 3 til 5 måltider.
function generer(bodyweight, goal, antal, vilIkke) {
  const athlete = { id: 'synthetic-adult-4447', age: 30, bodyweight, goal, kcal_target: 9999, protein_target: 999 }
  const c = openPortalPlan({ enabled: true, coachId: 'synthetic-coach', athlete, date: '2026-12-21', storage: () => memoryStorage(),
    today: '2026-12-19', oensker: raekker(vilIkke) }).controller
  const kcal = c.snapshot().suggestion?.kcal
  const v = regler.antalTilGenerer(antal, kcal)
  assert.equal(c.generate(forslagSkabelon(tomme, v.antal, true), { holdAntal: v.hold, aften: v.aften === true }), true)
  return { c, s: c.snapshot(), v }
}

export function maal() {
  let maaltider = 0, enRet = 0, enRetUdenTekst = 0, medIkke = 0, dage = 0, foerMange = 0
  const eksempler = []
  for (const [ik, vilIkke] of Object.entries(IKKE)) for (const bodyweight of [55, 65, 75, 85, 95, 105, 115, 125])
    for (const goal of ['cut', 'maintain', 'bulk']) for (const antal of ['', '3', '4', '5']) {
      const { s } = generer(bodyweight, goal, antal, vilIkke)
      dage++
      const tider = regler.maaltidsTider(s.meals.map(m => m.name))
      if (!antal && tider.filter(t => t && t.kl < regler.DAG_SLUT_KL).length > 2) foerMange++
      s.meals.forEach((meal, j) => {
        maaltider++
        const retter = [meal, ...(s.valg?.[j] ?? [])]
        if (retter.some(r => r.items.some(item => vilIkke.includes(item.food.name)))) {
          medIkke++
          if (eksempler.length < 3) eksempler.push(`${ik} ${bodyweight} kg ${goal} ${antal || 'auto'} ${meal.name}`)
        }
        if (retter.length < valg.MIN_ALTERNATIVER) {
          enRet++
          if (!(typeof s.valgGrund?.[j] === 'string' && s.valgGrund[j].startsWith('Kun én ret'))) enRetUdenTekst++
        }
      })
    }
  return { dage, maaltider, enRet, enRetUdenTekst, medIkke, foerMange, eksempler }
}

test('4447: Generér i editoren bruger aldrig en "vil ikke have"-vare og giver mindst 2 retter (højst 2 % med én ret, med tekst)', () => {
  const m = maal()
  console.log(`4447 maaling: ${JSON.stringify(m)}`)
  assert.equal(m.medIkke, 0, `${m.medIkke} af ${m.maaltider} måltider med "vil ikke have": ${m.eksempler.join('; ')}`)
  assert.ok(m.enRet <= 0.02 * m.maaltider, `${m.enRet} af ${m.maaltider} måltider med kun én ret`)
  assert.equal(m.enRetUdenTekst, 0, `${m.enRetUdenTekst} måltider med én ret uden tekst til coachen`)
  // 4431: højst 2 måltider før kl. 16 uden valgt antal, også med "vil ikke have".
  assert.equal(m.foerMange, 0)
})

test('4447: uden ønsker er editorens måltider Generérs som før (4417 og 4431 bevaret)', () => {
  for (const antal of ['', '4']) {
    const { s, v } = generer(80, 'maintain', antal, [])
    const ventet = generateCoachGrams(forslagSkabelon(tomme, v.antal, true), s.planTargets, catalogFoods(FOODS), { holdAntal: v.hold, aften: v.aften === true })
    assert.deepEqual(s.meals.map(kcalAf), ventet.meals.map(kcalAf))
  }
})

test('4447: med "vil ikke have" holder dagen 4431s aftenandel og 5 % af målet', () => {
  const { s } = generer(85, 'maintain', '', IKKE.kyllingebryst)
  const tider = regler.maaltidsTider(s.meals.map(m => m.name))
  const alt = s.meals.reduce((sum, m) => sum + kcalAf(m), 0)
  const efter = s.meals.filter((m, i) => tider[i] && tider[i].kl >= regler.DAG_SLUT_KL).reduce((sum, m) => sum + kcalAf(m), 0)
  assert.ok(efter / alt >= 0.55, `${Math.round(100 * efter / alt)} % efter kl. 16`)
  assert.ok(Math.abs(alt - s.planTargets.kcal) <= 0.05 * s.planTargets.kcal, `${Math.round(alt)} mod ${s.planTargets.kcal}`)
})

test('4447: et måltid med kun én ret viser coachen én tydelig tekst i editoren', () => {
  const snap = { meals: [{ id: 'm1', name: 'Morgenmad', items: [] }], valg: [[]], valgGrund: [valg.GRUND_RAMMER], planTargets: null }
  const h = (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity).filter(x => x !== false && x != null) })
  const tekst = node => typeof node === 'string' ? node : node?.children ? node.children.map(tekst).join('') : ''
  const find = (node, pred) => !node || typeof node !== 'object' ? null : pred(node) ? node : node.children?.map(c => find(c, pred)).find(Boolean) ?? null
  const { c } = generer(80, 'maintain', '4', [])
  const tree = coachPlanView(h, { ...c.snapshot(), ...snap, meals: c.snapshot().meals.slice(0, 1) }, c)
  const linje = find(tree, n => n.props?.['data-valg-grund'] !== undefined)
  assert.ok(linje, 'ingen tekst til coachen')
  assert.equal(tekst(linje), valg.GRUND_RAMMER)
})

test('4447: loft på 10 ønsker pr. atlet; det 11. afvises med en tekst, og "vil ikke have" har sit eget loft', async () => {
  const rows = []
  const client = { from: () => ({
    select: () => ({ eq: (_, id) => ({ in: (__, slags) => Promise.resolve({ data: rows.filter(r => r.athlete_id === id && slags.includes(r.slags)), error: null }) }) }),
    insert: r => { rows.push(r); return Promise.resolve({ error: null }) } }) }
  for (let i = 0; i < valg.MAKS_OENSKE_RETTER; i++) assert.equal(await gemOenske(client, { athlete_id: 'a', slags: 'tekst', tekst: `ret ${i}` }), true)
  await assert.rejects(gemOenske(client, { athlete_id: 'a', slags: 'tekst', tekst: 'en til' }), e => e.loft === `Du kan højst have ${valg.MAKS_OENSKE_RETTER} ønsker. Fjern et ønske først.`)
  assert.equal(rows.length, valg.MAKS_OENSKE_RETTER)
  // En anden atlet og "vil ikke have" tælles for sig.
  assert.equal(await gemOenske(client, { athlete_id: 'b', slags: 'tekst', tekst: 'ret' }), true)
  assert.equal(await gemOenske(client, { athlete_id: 'a', slags: 'vil_ikke', varer: ['Kyllingebryst'] }), true)
  // Ønskerne fra tabellen bliver til Generérs ønsker inden for loftet, nyeste først.
  const o = valg.oenskerFraRaekker([...Array(12)].map((_, i) => ({ slags: 'tekst', tekst: `t${i}` })).concat(raekker(['Kyllingebryst', 'Ukendt vare'])))
  assert.equal(o.tekster.length, valg.MAKS_OENSKE_RETTER)
  assert.deepEqual(o.vilIkke, ['Kyllingebryst'])
  assert.doesNotThrow(() => valg.tjekOensker(o))
})
