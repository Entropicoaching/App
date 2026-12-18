import test from 'node:test'
import assert from 'node:assert/strict'
import { generateCoachGrams } from './coach/gramPlan.mjs'
import { catalogFoods } from './coach/model.mjs'
import { forslagSkabelon } from './coach/PortalPlan.mjs'
import { FOODS } from './foedevarer/index.mjs'
import * as regler from './maaltidsRegler.mjs'
import { lavUge, medAnbefaletAntal } from '../../../scripts/kostplan/lav-uge.mjs'

// Ordre 4417 (Marc 18. dec.: "backloade en del af kcal til om aftenen og ikke så meget om morgenen, [atletens] feedback
// er også der er for mange måltider mellem 7-16"). Højst 2 måltider før kl. 16, mindst 55 % af dagens kcal efter kl. 16,
// kcal og protein inden for 5 %, og protein i mindst 3 måltider med mindst 0,3 g/kg. Syntetiske mål (kropsvægt 65, 90
// og 110 kg, 1,8 til 2,2 g protein pr. kg, 45 % kulhydrat, resten fedt), ingen rigtige data.
const foods = catalogFoods(FOODS)
const byId = new Map(FOODS.map(food => [food.id, food]))
const KCAL_KG = [[2000, 65], [3100, 90], [3800, 110]]
const maal = (kcal, kg, gkg) => {
  const protein = Math.round(kg * gkg), carb = Math.round(kcal * 0.45 / 4)
  return { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9), kg }
}
const tomme = [[{ foodId: '' }], [{ foodId: '' }], [{ foodId: '' }]]

// meals: [{ name, kcal, protein }]; giver en liste af brud for dagen.
function tjekDag(navn, meals, t) {
  const brud = []
  const tider = regler.maaltidsTider(meals.map(m => m.name))
  const kcal = meals.reduce((s, m) => s + m.kcal, 0), protein = meals.reduce((s, m) => s + m.protein, 0)
  const foer = meals.filter((m, i) => tider[i] && tider[i].kl < regler.DAG_SLUT_KL).length
  const efter = meals.filter((m, i) => tider[i] && tider[i].kl >= regler.DAG_SLUT_KL).reduce((s, m) => s + m.kcal, 0) / kcal
  const proteinMaaltider = meals.filter(m => m.protein >= 0.3 * t.kg).length
  if (tider.some(tid => !tid)) brud.push(`${navn}: måltid uden tidsrum (${meals.map(m => m.name).join(', ')})`)
  if (foer > 2) brud.push(`${navn}: ${foer} måltider før kl. 16`)
  if (efter < 0.55) brud.push(`${navn}: ${Math.round(efter * 100)} % kcal efter kl. 16`)
  if (Math.abs(kcal - t.kcal) > 0.05 * t.kcal) brud.push(`${navn}: kcal ${((kcal - t.kcal) / t.kcal * 100).toFixed(1)} %`)
  if (Math.abs(protein - t.protein) > 0.05 * t.protein) brud.push(`${navn}: protein ${((protein - t.protein) / t.protein * 100).toFixed(1)} %`)
  if (proteinMaaltider < 3) brud.push(`${navn}: kun ${proteinMaaltider} måltider med mindst 0,3 g/kg protein`)
  return brud
}

test('4417: tidsrum pr. måltid; mellemmåltider efter frokost ligger efter kl. 16', () => {
  const tekst = navne => regler.maaltidsTider(navne).map(t => t?.tekst ?? null)
  assert.deepEqual(tekst(['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad']), ['kl. 7-9', 'kl. 12-13', 'kl. 16-17', 'kl. 18-19.30'])
  assert.deepEqual(tekst(['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3']),
    ['kl. 7-9', 'kl. 12-13', 'kl. 16-17', 'kl. 18-19.30', 'kl. 20-21', 'kl. 21-22'])
  // Et mellemmåltid før frokost er formiddag (tæller før kl. 16); et navn med eget klokkeslæt bruger det.
  assert.deepEqual(regler.maaltidsTider(['Morgenmad', 'Mellemmåltid', 'Frokost']).map(t => t.kl), [7, 10, 12])
  assert.deepEqual(regler.maaltidsTider(['Kl. 18:30 · Aftensmad', 'Måltid 2']), [{ kl: 18.5, tekst: null }, null])
  assert.equal(regler.foerKl16(['Morgenmad', 'Mellemmåltid', 'Frokost', 'Aftensmad']), 3)
  // Morgenmaden er dagens mindste dagmåltid, og de to dagmåltider har tilsammen højst 45 %.
  assert.ok(regler.DAGMAALTID_ANDEL.morgenmad < regler.DAGMAALTID_ANDEL.frokost)
  assert.ok(regler.DAGMAALTID_ANDEL.morgenmad + regler.DAGMAALTID_ANDEL.frokost <= 0.45)
})

test('4417: coachens Generér uden valg lægger mindst 55 % af kcal efter kl. 16 ved 2.000, 3.100 og 3.800 kcal', () => {
  const brud = []
  for (const [kcal, kg] of KCAL_KG) for (const gkg of [1.8, 2.0, 2.2]) {
    const t = maal(kcal, kg, gkg), valg = regler.antalTilGenerer('', kcal)
    const plan = generateCoachGrams(forslagSkabelon(tomme, valg.antal, true), t, foods, { holdAntal: valg.hold })
    const sum = (m, key) => m.items.reduce((s, it) => s + it.food.per100g[key] * it.grams / 100, 0)
    brud.push(...tjekDag(`${kcal} kcal, ${t.protein} g protein`, plan.meals.map(m => ({ name: m.name, kcal: sum(m, 'kcal'), protein: sum(m, 'protein') })), t))
  }
  assert.deepEqual(brud, [])
})

// lav-uge med en dagtype, der har et formiddagsmellemmåltid: det flyttes til efter frokost, og ekstra måltider kommer
// efter kl. 16. Morgenmaden har en proteinkilde (skyr); uden den kan proteinet ikke nå 0,3 g/kg i 3 måltider.
const morgen = { name: 'Morgenmad', items: ['Havregryn', 'Mælk minimælk', 'Skyr naturel', 'Æble'] }
const frokost = { name: 'Frokost', items: ['Rugbrød', 'Kyllingebryst', 'Æg helt', 'Agurk', 'Tomat'] }
const mellem = { name: 'Mellemmåltid', items: ['Skyr naturel', 'Müsli uden sukker', 'Banan'] }
const aften1 = { name: 'Aftensmad', items: ['Ris kogt', 'Laks fersk', 'Broccoli', 'Olivenolie'] }
const aften2 = { name: 'Aftensmad', items: ['Pasta kogt', 'Hakket oksekød 8%', 'Peberfrugt rød', 'Olivenolie'] }
const ind = (kcal, protein) => {
  const fat = Math.round(0.3 * kcal / 9 / 5) * 5
  return { athleteId: '44170000-0000-4000-8000-00000000a001', goal: 'vedligehold', intensity: 0.5, rationale: 'Syntetisk kostklient.',
    basisAsOf: '2026-12-18', targets: { kcal, protein, as_of: '2026-12-18' }, fat, carb: Math.round((kcal - 4 * protein - 9 * fat) / 4 / 5) * 5,
    start: '2026-12-21', dagtyper: [[morgen, mellem, frokost, aften1], [morgen, frokost, mellem, aften2]] }
}

test('4417: lav-uge lægger ekstra og formiddagens mellemmåltider efter kl. 16', () => {
  for (const kcal of [2000, 3100, 3800]) {
    const navne = medAnbefaletAntal([morgen, mellem, frokost, aften1], kcal).map(m => m.name)
    assert.equal(regler.foerKl16(navne), 2, `${kcal}: ${navne.join(', ')}`)
    assert.equal(navne.length, regler.anbefaletAntal(kcal))
  }
})

test('4417: lav-uge lægger mindst 55 % af kcal efter kl. 16 hver dag ved 2.000, 3.100 og 3.800 kcal', () => {
  const brud = []
  for (const [kcal, protein] of [[2000, 140], [3100, 190], [3800, 240]]) {
    let ugeplan
    try { ({ ugeplan } = lavUge(ind(kcal, protein))) } catch (e) { brud.push(`${kcal}: ${e.message.slice(0, 200)}`); continue }
    for (const day of ugeplan.days) {
      const meals = day.meals.map(meal => ({ name: meal.name,
        kcal: meal.portions.reduce((s, x) => s + x.grams * byId.get(x.foodId).nutrientsPer100g.energyKcal / 100, 0),
        protein: meal.portions.reduce((s, x) => s + x.grams * byId.get(x.foodId).nutrientsPer100g.proteinG / 100, 0) }))
      brud.push(...tjekDag(`lav-uge ${kcal} ${day.date}`, meals, { kcal, protein, kg: protein / 2 }))
    }
  }
  assert.deepEqual(brud, [])
})

test('4417: ugen viser tidsrummet på atletens kort og i coachens visninger', async () => {
  const { typeEtiket, dagensTider } = await import('./atlet/UgeDage.mjs')
  const dag = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2'].map((name, i) => ({ id: 'm' + i, name }))
  const tider = dagensTider(dag)
  assert.deepEqual(tider, ['kl. 7-9', 'kl. 12-13', 'kl. 16-17', 'kl. 18-19.30', 'kl. 20-21'])
  assert.match(typeEtiket(dag[2], tider[2]), /^kl\. 16-17 · /)
  // Et klokkeslæt i coachens eget navn går forud for tidsrummet.
  assert.match(typeEtiket({ name: 'Kl. 18:30 · Aftensmad' }, 'kl. 18-19.30'), /^18:30 · /)
  assert.equal(regler.tidsrumTekst(dag, 4), ' · kl. 20-21')
  assert.equal(regler.tidsrumTekst([{ name: 'Måltid 2' }], 0), '')
})
