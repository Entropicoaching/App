// Ordre 4425 (Marc 18. dec.: "der skal være både en kontrol men også en mulighed for individuel variation på dagen alt
// efter hvad der passer i livet"). Hver handling på dagen, resten af dagen rammer kcal og protein inden for 5 % med 450 g
// pr. måltid, en kort besked når det ikke kan nås, og coachens sendte måltider ændres aldrig. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { dagMedAfvigelser, dagSum, bytMuligheder, ugeLinje, ugeDetaljer, fasteMoenstre, gyldig } from './variation4425.mjs'
import { typeNavn } from './iDag4418.mjs'
import { MAX_MAALTID_GRAM } from '../maaltidsRegler.mjs'

const v = (name, grams, kcal100, protein100) => ({ name, grams, kcal100, protein100 })
const skyr = g => v('Skyr', g, 63, 11), havre = g => v('Havregryn', g, 370, 13), rug = g => v('Rugbrød', g, 220, 7)
const kyl = g => v('Kyllingebryst', g, 110, 23), ris = g => v('Ris kogt', g, 130, 3), laks = g => v('Laks', g, 200, 20)
const aeble = g => v('Æble', g, 52, 0.3), pasta = g => v('Pasta kogt', g, 150, 5), aeg = g => v('Æg', g, 140, 12.5)
// Coachens dag: ca. 2.600 kcal og 170 g protein, 5 måltider, det meste efter kl. 16 (4417).
function plan() {
  return [
    { id: 'm1', name: 'Morgenmad', foods: [skyr(200), havre(60)] },
    { id: 'm2', name: 'Frokost', foods: [rug(120), kyl(120)] },
    { id: 'm3', name: 'Kl. 15:30 · Mellemmåltid', foods: [skyr(150), aeble(150)] },
    { id: 'm4', name: 'Aftensmad', foods: [laks(180), ris(300)] },
    { id: 'm5', name: 'Aftensnack', foods: [skyr(200), havre(50)] },
  ]
}
const sumPlan = meals => meals.reduce((s, m) => {
  for (const f of m.foods) { s.kcal += f.kcal100 * f.grams / 100; s.protein += f.protein100 * f.grams / 100 }
  return s
}, { kcal: 0, protein: 0 })
const MAAL = (() => { const s = sumPlan(plan()); return { kcal: Math.round(s.kcal), protein: Math.round(s.protein) } })()
const inden5 = (sum, maal = MAAL) => {
  assert.ok(Math.abs(sum.kcal - maal.kcal) <= maal.kcal * 0.05, `kcal ${Math.round(sum.kcal)} mod ${maal.kcal}`)
  assert.ok(Math.abs(sum.protein - maal.protein) <= maal.protein * 0.05, `protein ${Math.round(sum.protein)} mod ${maal.protein}`)
}
const gramLoft = dag => dag.maaltider.forEach(m => assert.ok(m.foods.reduce((n, f) => n + f.grams, 0) <= MAX_MAALTID_GRAM, `${m.name} over 450 g`))

test('4425: uden afvigelser er dagen planen, og summen er målet', () => {
  const dag = dagMedAfvigelser(plan(), [], { maal: MAAL })
  inden5(dag.sum)
  assert.equal(dag.besked, null)
  assert.deepEqual(dag.maaltider.map(m => m.id), ['m1', 'm2', 'm3', 'm4', 'm5'])
})

test('4425: flyt et måltid i tid ændrer rækkefølgen, ikke mængden', () => {
  const dag = dagMedAfvigelser(plan(), [{ type: 'flyt', mealId: 'm3', minut: 20 * 60 }], { maal: MAAL })
  assert.deepEqual(dag.maaltider.map(m => m.id), ['m1', 'm2', 'm4', 'm3', 'm5'])
  assert.equal(dag.maaltider.find(m => m.id === 'm3').afvigelse, 'Flyttet')
  inden5(dag.sum)
})

test('4425: byt en ret med en anden fra ugens retter, og resten retter sig, så dagen stadig rammer', () => {
  const uge = [{ meal: plan()[3] }, { meal: { id: 'x', name: 'Aftensmad', foods: [kyl(200), pasta(250)] } }, { meal: { id: 'y', name: 'Frokost', foods: [rug(100)] } }]
  const muligheder = bytMuligheder(plan()[3], uge, typeNavn)
  assert.equal(muligheder.length, 1, 'kun aftensmad, og ikke den samme ret')
  assert.equal(muligheder[0].navn, 'Kyllingebryst og Pasta kogt')
  const dag = dagMedAfvigelser(plan(), [{ type: 'byt', mealId: 'm4', ret: muligheder[0] }], { maal: MAAL })
  assert.equal(dag.maaltider.find(m => m.id === 'm4').afvigelse, 'Byttet')
  inden5(dag.sum); gramLoft(dag)
})

test('4425: slå to måltider sammen; det ene forsvinder, og dagen rammer stadig', () => {
  const dag = dagMedAfvigelser(plan(), [{ type: 'saml', mealId: 'm4', medId: 'm5' }], { maal: MAAL })
  assert.equal(dag.maaltider.find(m => m.id === 'm5').status, 'samlet')
  assert.equal(dag.maaltider.find(m => m.id === 'm4').afvigelse, 'Slået sammen')
  inden5(dag.sum); gramLoft(dag)
})

test('4425: spring et måltid over; resten skaleres op inden for 5 % og 450 g', () => {
  const dag = dagMedAfvigelser(plan(), [{ type: 'spring', mealId: 'm3' }], { maal: MAAL })
  assert.equal(dag.maaltider.find(m => m.id === 'm3').status, 'sprunget')
  assert.ok(dag.maaltider.filter(m => m.status === 'aaben').every(m => m.skaleret))
  inden5(dag.sum); gramLoft(dag)
  assert.equal(dag.besked, null)
})

test('4425: spiste ude til frokost (lille, normal, stor) eller en vare fra listen; resten retter sig', () => {
  for (const skoen of ['lille', 'normal', 'stor']) {
    const dag = dagMedAfvigelser(plan(), [{ type: 'ude', mealId: 'm2', skoen }], { maal: MAAL, spist: m => m.id === 'm1' })
    assert.match(dag.maaltider.find(m => m.id === 'm2').afvigelse, new RegExp(`Spist ude \\(${skoen}\\)`))
    inden5(dag.sum); gramLoft(dag)
  }
  const vare = { navn: 'Sandwich med kylling', kcal: 600, protein: 32 }
  const dag = dagMedAfvigelser(plan(), [{ type: 'ude', mealId: 'm2', vare }], { maal: MAAL })
  assert.equal(dag.maaltider.find(m => m.id === 'm2').afvigelse, 'Spist ude: Sandwich med kylling')
  inden5(dag.sum); gramLoft(dag)
  // En burger på 1.100 kcal på en dag på ca. 2.000 kcal: resten sættes ned, og det siges kort, at dagen er over.
  const burger = dagMedAfvigelser(plan(), [{ type: 'ude', mealId: 'm2', vare: { navn: 'Burger med pommes', kcal: 1100, protein: 40 } }], { maal: MAAL })
  assert.match(burger.besked, /^Dagen er ca\. \d+ kcal over\./)
})

test('4425: kan det ikke nås, siges det kort i stedet for at gætte', () => {
  // Morgen og frokost sprunget over, mellemmåltidet spist ude (lille), og kun to måltider tilbage med loftet 450 g.
  const dag = dagMedAfvigelser(plan(), [{ type: 'spring', mealId: 'm1' }, { type: 'spring', mealId: 'm2' }, { type: 'ude', mealId: 'm3', skoen: 'lille' }], { maal: MAAL })
  gramLoft(dag)
  assert.match(dag.besked, /^Du mangler ca\. \d+ g protein, fx skyr til aften\.$/)
  // Alle måltider brugt: også en kort besked.
  const tom = dagMedAfvigelser(plan(), ['m1', 'm2', 'm3', 'm4', 'm5'].map(mealId => ({ type: 'spring', mealId })), { maal: MAAL })
  assert.match(tom.besked, /^Du mangler ca\./)
})

test('4425: coachens sendte måltider ændres aldrig, uanset handlinger', () => {
  const meals = plan(), kopi = JSON.stringify(meals)
  Object.freeze(meals); meals.forEach(m => { Object.freeze(m); Object.freeze(m.foods); m.foods.forEach(Object.freeze) })
  dagMedAfvigelser(meals, [{ type: 'spring', mealId: 'm3' }, { type: 'saml', mealId: 'm4', medId: 'm5' }, { type: 'ude', mealId: 'm2', skoen: 'stor' },
    { type: 'flyt', mealId: 'm1', minut: 9 * 60 }], { maal: MAAL })
  assert.equal(JSON.stringify(meals), kopi)
})

test('4425: et spist måltid ligger fast; ukendte handlinger ignoreres', () => {
  const dag = dagMedAfvigelser(plan(), [{ type: 'spring', mealId: 'm1' }, { type: 'slet', mealId: 'm2' }], { maal: MAAL, spist: m => m.id === 'm1' })
  assert.equal(dag.maaltider.find(m => m.id === 'm1').status, 'spist')
  assert.equal(gyldig({ type: 'slet', mealId: 'm2' }), false)
  inden5(dagSum(dag.maaltider))
})

test('4425: coachens ugelinje, detaljer og faste mønstre til kost-skillen', () => {
  const rows = [
    { dato: '2026-12-11', handlinger: [{ type: 'ude', mealId: 'm2', skoen: 'normal' }] },
    { dato: '2026-12-14', handlinger: [{ type: 'flyt', mealId: 'm3', minut: 1200 }, { type: 'spring', mealId: 'm5' }] },
    { dato: '2026-12-18', handlinger: [{ type: 'ude', mealId: 'm2', skoen: 'stor' }] },
    { dato: '2026-12-16', handlinger: [] },
  ]
  assert.equal(ugeLinje(rows.slice(1)), '2 dage tilpasset, 1 spist ude')
  assert.equal(ugeLinje(rows.slice(1, 2)), '1 dag tilpasset')
  assert.equal(ugeLinje([]), null)
  const navn = { m2: 'Frokost', m3: 'Mellemmåltid', m5: 'Aftensnack' }
  assert.deepEqual(ugeDetaljer(rows.slice(1), id => navn[id]), ['man 14. dec.: mellemmåltid flyttet, aftensnack sprunget over', 'fre 18. dec.: frokost spist ude (stor)'])
  assert.deepEqual(fasteMoenstre(rows, id => navn[id]), [{ dag: 'fre', type: 'ude', maaltid: 'frokost', gange: 2 }])
})

test('4425: coachen læser én linje pr. atlet for de sidste 7 dage; uden tabel ingen linje', async () => {
  const { laesKostVariation } = await import('../../coach/kostVariation4425.mjs')
  const rows = [
    { athlete_id: 'a', dato: '2026-12-18', handlinger: [{ type: 'ude', mealId: 'm2', skoen: 'normal', navn: 'Frokost' }] },
    { athlete_id: 'a', dato: '2026-12-17', handlinger: [{ type: 'spring', mealId: 'm3', navn: 'Mellemmåltid' }] },
    { athlete_id: 'b', dato: '2026-12-18', handlinger: [] },
  ]
  const klient = svar => ({ from: () => { const q = { select: () => q, in: () => q, gte: () => q, lte: () => q, limit: () => Promise.resolve(svar) }; return q } })
  const ud = await laesKostVariation(klient({ data: rows, error: null }), ['a', 'b'], '2026-12-19')
  assert.deepEqual(ud, { a: { linje: '2 dage tilpasset, 1 spist ude', detaljer: ['tor 17. dec.: mellemmåltid sprunget over', 'fre 18. dec.: frokost spist ude (normal)'] } })
  assert.deepEqual(await laesKostVariation(klient({ data: null, error: { code: '42P01' } }), ['a'], '2026-12-19'), {})
})

test('4425: et uspist måltid, der er mere end 90 minutter passeret, regnes som planlagt og skaleres ikke', () => {
  // Kl. 13: morgenmaden kl. 7 er passeret; frokosten spist ude; kun mellemmåltid og aften retter sig.
  const dag = dagMedAfvigelser(plan(), [{ type: 'ude', mealId: 'm2', skoen: 'normal' }], { maal: MAAL, nuMinut: 13 * 60 })
  const morgen = dag.maaltider.find(m => m.id === 'm1')
  assert.equal(morgen.forbi, true)
  assert.deepEqual(morgen.foods.map(f => f.grams), [200, 60])
  inden5(dag.sum); gramLoft(dag)
})
