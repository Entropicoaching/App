import test from 'node:test'
import assert from 'node:assert/strict'
import { catalogFoods } from './coach/model.mjs'
import { FOODS } from './foedevarer/index.mjs'
import * as regler from './maaltidsRegler.mjs'
import { samletIndkoeb } from './faelles/faellesIndkoeb.mjs'
import { fordelingOk, kobletKandidater, genererKoblet, kobletAntal, kobletValg, husKobling, kobletKcal, laesAften, gemAften, laastAftensmad, tomSkabelon } from './kobletAften4420.mjs'
import { lavUge } from '../../../scripts/kostplan/lav-uge.mjs'

// Ordre 4420 (Marc 18. dec.: "backloade en del af kcal til om aftenen ... for mange måltider mellem 7-16"; koblingen fra
// 4394). To koblede atleter på 2.000 og 3.100 kcal: samme aftensmad på samme tid, egne gram, hver inden for 5 % kcal og
// protein og med 4417's fordeling; den store får et ekstra aftenmåltid frem for en større frokost; fælles indkøb uden
// dubletter. Syntetiske mål (65 og 90 kg), ingen navne og ingen rigtige data.
const foods = catalogFoods(FOODS)
const byId = new Map(FOODS.map(food => [food.id, food]))
const maal = (kcal, kg, gkg = 2) => {
  const protein = Math.round(kg * gkg), carb = Math.round(kcal * 0.45 / 4)
  return { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9), kg }
}
const LILLE = [2000, 65], STOR = [3100, 90]

// meals: [{ name, kcal, protein }] for én dag; giver brud og dagens tal.
function dag(navn, meals, t) {
  const brud = [], tider = regler.maaltidsTider(meals.map(m => m.name))
  const kcal = meals.reduce((s, m) => s + m.kcal, 0), protein = meals.reduce((s, m) => s + m.protein, 0)
  const foer = meals.filter((m, i) => tider[i]?.kl < regler.DAG_SLUT_KL).length
  const efterAntal = meals.filter((m, i) => tider[i]?.kl >= regler.DAG_SLUT_KL).length
  const efter = meals.filter((m, i) => tider[i]?.kl >= regler.DAG_SLUT_KL).reduce((s, m) => s + m.kcal, 0) / kcal
  const frokost = (meals.find(m => regler.maaltidsType(m.name) === 'frokost')?.kcal ?? 0) / kcal
  if (foer > 2) brud.push(`${navn}: ${foer} måltider før kl. 16`)
  if (efter < 0.55) brud.push(`${navn}: ${Math.round(efter * 100)} % kcal efter kl. 16`)
  if (Math.abs(kcal - t.kcal) > 0.05 * t.kcal) brud.push(`${navn}: kcal ${((kcal - t.kcal) / t.kcal * 100).toFixed(1)} %`)
  if (Math.abs(protein - t.protein) > 0.05 * t.protein) brud.push(`${navn}: protein ${((protein - t.protein) / t.protein * 100).toFixed(1)} %`)
  return { brud, efterAntal, frokost, aftenTid: tider[meals.findIndex(m => regler.maaltidsType(m.name) === 'aftensmad')]?.tekst }
}
const coachDag = (navn, plan, t) => dag(navn, plan.meals.map(m => ({ name: m.name,
  kcal: m.items.reduce((s, it) => s + it.food.per100g.kcal * it.grams / 100, 0),
  protein: m.items.reduce((s, it) => s + it.food.per100g.protein * it.grams / 100, 0) })), t)
const aftenAf = plan => plan.meals.find(m => regler.maaltidsType(m.name) === 'aftensmad').items

test('4420: antal måltider for koblede; stor forskel giver den store et ekstra måltid efter aftensmaden', () => {
  assert.equal(kobletAntal(3100, 2000), 5)
  assert.equal(kobletAntal(2000, 3100), 4)
  // Stor forskel, men samme anbefalede antal: den store får ét mere (efter aftensmaden).
  assert.equal(kobletAntal(2700, 2000), 5)
  assert.equal(kobletAntal(2400, 2000), regler.anbefaletAntal(2400))
  assert.equal(kobletAntal(3100, 0), regler.anbefaletAntal(3100))
  const navne = tomSkabelon(5).map(m => m.name)
  assert.deepEqual(regler.maaltidsTider(navne).map(t => t.tekst), ['kl. 7-9', 'kl. 12-13', 'kl. 16-17', 'kl. 18-19.30', 'kl. 20-21'])
  assert.deepEqual(kobletValg(3100, { kcal: 2000 }), { antal: '5', hold: true, anbefal: null, aften: true })
  assert.equal(kobletValg(3100, null), undefined)
  const m = (name, kcal) => ({ name, items: [{ food: { per100g: { kcal: 100 } }, grams: kcal }] })
  assert.equal(fordelingOk([m('Morgenmad', 400), m('Frokost', 400), m('Aftensmad', 1200)]), true)
  assert.equal(fordelingOk([m('Morgenmad', 600), m('Frokost', 600), m('Aftensmad', 800)]), false)
  assert.equal(fordelingOk([m('Morgenmad', 100), m('Mellemmåltid', 100), m('Frokost', 100), m('Aftensmad', 1200)]), false)
  const ids = [FOODS.find(f => f.name === 'Laks fersk').id]
  assert.deepEqual(kobletKandidater(tomSkabelon, 5, ids, { [ids[0]]: 200 }).map(k => [k.length, k.find(x => x.name === 'Aftensmad').items[0].minGrams]), [[5, '200'], [5, '125'], [6, '125']])
  assert.equal(kobletKandidater(tomSkabelon, 5, ids, null, { valgtAntal: true }).length, 1)
})

test('4420: coachens Generér for to koblede (2.000 og 3.100 kcal): samme aftensmad, egne gram, hver inden for 5 % og 4417', () => {
  const brud = []
  for (const gkg of [1.8, 2.0, 2.2]) {
    const a = maal(...LILLE, gkg), b = maal(...STOR, gkg)
    for (const [x, y] of [[a, b], [b, a]]) {
      const [px, py] = genererKoblet([{ targets: x }, { targets: y }], foods)
      const navn = `${gkg} g/kg, ${x.kcal} først`
      assert.deepEqual(aftenAf(px).map(i => i.food.id), aftenAf(py).map(i => i.food.id), `${navn}: samme aftensmad`)
      const dx = coachDag(`${navn} ${x.kcal}`, px, x), dy = coachDag(`${navn} ${y.kcal}`, py, y)
      brud.push(...dx.brud, ...dy.brud)
      assert.equal(dx.aftenTid, 'kl. 18-19.30'); assert.equal(dy.aftenTid, dx.aftenTid)
      const [lille, stor, dl, ds] = x.kcal < y.kcal ? [px, py, dx, dy] : [py, px, dy, dx]
      // Egne gram: den store spiser mere af samme ret (mindst den lilles gram prøves først, se kobletKandidater).
      const aftenKcal = p => aftenAf(p).reduce((t, it) => t + it.food.per100g.kcal * it.grams / 100, 0)
      assert.ok(aftenKcal(stor) > aftenKcal(lille), `${navn}: aftensmaden ${Math.round(aftenKcal(stor))} mod ${Math.round(aftenKcal(lille))} kcal`)
      // Ekstra aftenmåltid frem for en større frokost.
      assert.ok(ds.efterAntal > dl.efterAntal, `${navn}: den store har mindst ét måltid mere efter kl. 16`)
      assert.ok(ds.frokost <= dl.frokost + 0.03, `${navn}: frokosten ${Math.round(ds.frokost * 100)} % mod ${Math.round(dl.frokost * 100)} %`)
    }
  }
  assert.deepEqual(brud, [])
})

test('4420: coachen gemmer husstandens aftensmad, og den anden atlets Generér låser den', async () => {
  const rows = [{ athlete_id: 'a', husstand_id: 'h', kcal_maal: 2000 }, { athlete_id: 'b', husstand_id: 'h', kcal_maal: 3100 }, { athlete_id: 'c', husstand_id: null }]
  assert.deepEqual(husKobling(rows, 'a'), { husstandId: 'h', andenId: 'b', kcal: 3100 })
  assert.equal(husKobling(rows, 'c'), null)
  // Uden kcal_maal i husstanden læses den koblede atlets kcal_target.
  const uden = husKobling([{ athlete_id: 'a', husstand_id: 'h' }, { athlete_id: 'b', husstand_id: 'h', kcal_maal: null }], 'a')
  assert.deepEqual(uden, { husstandId: 'h', andenId: 'b', kcal: null })
  const klient = kcal => ({ from: () => ({ select: () => ({ eq: (k, v) => ({ maybeSingle: async () => ({ data: v === 'b' ? { id: 'b', kcal_target: kcal } : null }) }) }) }) })
  assert.deepEqual(await kobletKcal(klient(3100), uden), { husstandId: 'h', andenId: 'b', kcal: 3100 })
  assert.equal(await kobletKcal(klient(null), uden), null)
  const mem = new Map(), storage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }
  const [lille] = genererKoblet([{ targets: maal(...LILLE) }, { targets: maal(...STOR) }], foods)
  assert.equal(laesAften(storage, 'h', '2026-12-21'), null)
  const gemt = gemAften(storage, 'h', '2026-12-21', lille.meals, 2000)
  assert.deepEqual(laesAften(storage, 'h', '2026-12-21'), gemt)
  const laast = laastAftensmad(tomSkabelon(5), gemt.ids, gemt.gram).find(m => m.name === 'Aftensmad').items
  assert.deepEqual(laast.map(i => i.foodId), gemt.ids)
  laast.forEach(i => assert.ok(Number(i.minGrams) >= Math.min(Number(i.maxGrams), gemt.gram[i.foodId])))
})

// lav-uge med koblingen: den lille først, den store med --aftensmad-fra (aftensmadFra).
const morgen = { name: 'Morgenmad', items: ['Havregryn', 'Mælk minimælk', 'Skyr naturel', 'Æble'] }
const frokost = { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Æg helt', 'Agurk', 'Tomat'] }
const mellem = { name: 'Mellemmåltid', items: ['Skyr naturel', 'Müsli uden sukker', 'Banan'] }
const aften1 = { name: 'Aftensmad', items: ['Ris kogt', 'Laks fersk', 'Broccoli', 'Olivenolie'] }
const aften2 = { name: 'Aftensmad', items: ['Pasta kogt', 'Hakket oksekød 8%', 'Peberfrugt rød', 'Olivenolie'] }
const ind = (kcal, protein, n, dagtyper) => {
  const fat = Math.round(0.3 * kcal / 9 / 5) * 5
  return { athleteId: `44200000-0000-4000-8000-00000000a00${n}`, goal: 'vedligehold', intensity: 0.5, rationale: 'Syntetisk kostklient.',
    basisAsOf: '2026-12-18', targets: { kcal, protein, as_of: '2026-12-18' }, fat, carb: Math.round((kcal - 4 * protein - 9 * fat) / 4 / 5) * 5,
    start: '2026-12-21', dagtyper }
}
const ugeDag = (navn, day, t) => dag(navn, day.meals.map(meal => ({ name: meal.name,
  kcal: meal.portions.reduce((s, x) => s + x.grams * byId.get(x.foodId).nutrientsPer100g.energyKcal / 100, 0),
  protein: meal.portions.reduce((s, x) => s + x.grams * byId.get(x.foodId).nutrientsPer100g.proteinG / 100, 0) })), t)

test('4420: lav-uge med aftensmadFra: samme aftensmad hver dag, egne gram, 4417, og fælles indkøb uden dubletter', () => {
  const lilleInd = ind(2000, 140, 1, [[morgen, mellem, frokost, aften1], [morgen, frokost, mellem, aften2]])
  // Den store har en anden aftensmad i sin dagtype; koblingen erstatter den med den lilles.
  const storInd = ind(3100, 190, 2, [[morgen, frokost, mellem, aften2]])
  const lille = lavUge(lilleInd).ugeplan
  const stor = lavUge(storInd, { aftensmadFra: lille }).ugeplan
  const brud = []
  for (const [i, d] of stor.days.entries()) {
    const al = lille.days[i].meals.find(m => m.name === 'Aftensmad'), as = d.meals.find(m => m.name === 'Aftensmad')
    assert.deepEqual(as.portions.map(p => p.foodId), al.portions.map(p => p.foodId), `${d.date}: samme aftensmad`)
    as.portions.forEach((p, k) => assert.ok(p.grams >= al.portions[k].grams, `${d.date}: ${p.foodId} ${p.grams} mod ${al.portions[k].grams}`))
    const dl = ugeDag(`lille ${d.date}`, lille.days[i], { kcal: 2000, protein: 140 }), ds = ugeDag(`stor ${d.date}`, d, { kcal: 3100, protein: 190 })
    brud.push(...dl.brud, ...ds.brud)
    assert.equal(ds.aftenTid, dl.aftenTid)
    assert.equal(ds.efterAntal, dl.efterAntal + 1, `${d.date}: den store har et ekstra aftenmåltid`)
  }
  assert.deepEqual(brud, [])
  // Husstandens fælles liste i appen (faellesIndkoeb, samme som HusstandIndkoeb4394) får begges gram for ugen.
  const medlem = (n, uge) => ({ athleteId: 'p' + n, navn: 'Person ' + n, result: { complete: true, dates: uge.days.map(d => d.date),
    items: uge.days.flatMap(d => d.meals.flatMap(m => m.portions.map(p => ({ foodId: p.foodId, grams: p.grams })))) } })
  const liste = samletIndkoeb([medlem(1, lille), medlem(2, stor)])
  const noegler = [...liste.pakninger, ...liste.gram].map(r => r.key)
  assert.equal(new Set(noegler).size, noegler.length, `dubletter i indkøbslisten: ${noegler.join(', ')}`)
  // Fælles ret summeres én gang: hver vare fra aftensmaden står på én linje med begges gram tilsammen.
  const sum = id => [lille, stor].reduce((s, u) => s + u.days.reduce((t, d) => t + d.meals.flatMap(m => m.portions).filter(p => p.foodId === id).reduce((a, p) => a + p.grams, 0), 0), 0)
  for (const id of new Set(lille.days.flatMap(d => d.meals.find(m => m.name === 'Aftensmad').portions.map(p => p.foodId)))) {
    const navn = byId.get(id).name, raekker = [...liste.pakninger, ...liste.gram].filter(r => r.key === navn)
    assert.equal(raekker.length, 1, `${navn} én linje`)
    assert.equal(Math.round(raekker[0].behovGram ?? raekker[0].gram), sum(id), `${navn}: begges gram`)
    assert.deepEqual(raekker[0].hvem.sort(), ['Person 1', 'Person 2'])
  }
})
