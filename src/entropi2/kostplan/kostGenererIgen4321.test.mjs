import test from 'node:test'
import assert from 'node:assert/strict'
import { generateCoachGrams } from './coach/gramPlan.mjs'
import { dagTilRaekker, forslagSkabelon, retVare } from './coach/PortalPlan.mjs'
import { FOODS } from './foedevarer/index.mjs'
import { catalogFoods } from './coach/model.mjs'

// Ordre 4321 (KONTROL 4319: 3.000 kcal, 4 måltider gav 2.532 kcal og 158,6 g protein, efter en aktiveret plan samme dag).
// Coachens vej i appen: Generér i editoren, Aktivér, så "Ret denne dag" og "Flere rettelser", som udfylder editoren med
// dagens varer og grænser på ±20 % (dagTilRaekker, kun dage med højst 3 måltider). KONTROL tømte første række i hvert
// måltid (som 4298's e2e) og valgte 4 måltider; resten af dagens varer blev stående, låst omkring de gamle gram.
// Med valgt antal tæller dagens urørte rækker ikke som coachens valg; rettede eller tilføjede rækker gør.
// Grænser som kostHoejeMaal4304: kcal inden for 7 % og protein inden for 10 %, valgt antal måltider.
const foods = catalogFoods(FOODS)
const maal = (kcal, pp, cp = 0.45) => {
  const protein = Math.round(kcal * pp / 4), carb = Math.round(kcal * cp / 4)
  return { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }
}
const tomme = () => [0, 1, 2].map(() => [{ foodId: '', grams: '' }])
const generer = (rows, antal, kcal) => generateCoachGrams(forslagSkabelon(rows, String(antal), true), maal(kcal, 0.30), foods, { holdAntal: true })
// Aktivér: dagen, som ClaudeWeek giver "Ret denne dag" (måltider med portioner).
const aktiver = plan => ({ date: '2026-12-16', meals: plan.meals.map(m => ({ name: m.name, portions: m.items.map(it => ({ foodId: it.food.id, grams: it.grams })) })) })
// "Ret denne dag" og "Flere rettelser": dagens rækker, eller en tom editor (dage over 3 måltider).
const retDag = dag => dagTilRaekker(dag) ?? tomme()
// KONTROL 4319: første række i hvert måltid tømmes (fødevare, mindst og højst).
const toemFoersteRaekke = rows => rows.map(items => items.map((item, i) => i ? item
  : retVare(retVare(retVare(item, 'foodId', ''), 'minGrams', ''), 'maxGrams', '')))
function afvigelse(plan, kcal) {
  const t = maal(kcal, 0.30), all = plan.meals.flatMap(m => m.items)
  const sum = key => all.reduce((s, it) => s + it.food.per100g[key] * it.grams / 100, 0)
  return { kcal: (sum('kcal') - t.kcal) / t.kcal * 100, protein: (sum('protein') - t.protein) / t.protein * 100 }
}
function fund(plan, kcal, label) {
  const d = afvigelse(plan, kcal), ud = []
  if (plan.meals.length !== 4) ud.push(`${label}: ${plan.meals.length} måltider`)
  if (Math.abs(d.kcal) > 7 || Math.abs(d.protein) > 10) ud.push(`${label}: kcal ${d.kcal.toFixed(1)} %, protein ${d.protein.toFixed(1)} %`)
  return ud
}

test('4321: 3.000/4 og 3.800/4 tre kørsler i træk med aktivering imellem rammer målet hver gang', () => {
  const ud = []
  for (const kcal of [3000, 3800]) {
    // Editoren tom hver gang (aktiverede dage med 4 måltider udfylder ikke editoren).
    let rows = tomme()
    for (let k = 1; k <= 3; k++) { const p = generer(rows, 4, kcal); ud.push(...fund(p, kcal, `${kcal}/4 kørsel ${k}`)); rows = retDag(aktiver(p)) }
    // KONTROL 4319's vej: en aktiveret dag med 3 måltider, så tre kørsler med 4 måltider via "Ret denne dag", hvor
    // coachen tømmer første række i hvert måltid.
    for (const foerst of [2400, kcal]) {
      let dag = aktiver(generer(tomme(), 3, foerst))
      for (let k = 1; k <= 3; k++) {
        const p = generer(toemFoersteRaekke(retDag(dag)), 4, kcal)
        ud.push(...fund(p, kcal, `${foerst}/3 aktiveret, ${kcal}/4 kørsel ${k} (første række tømt)`)); dag = aktiver(p)
      }
      // Samme, men coachen rører ingen rækker og vælger kun 4 måltider.
      const p = generer(retDag(aktiver(generer(tomme(), 3, foerst))), 4, kcal)
      ud.push(...fund(p, kcal, `${foerst}/3 aktiveret, ${kcal}/4 urørt`))
    }
  }
  assert.deepEqual(ud, [])
})

test('4321: rækker, coachen selv retter eller tilføjer efter "Ret denne dag", bliver i forslaget', () => {
  const dag = aktiver(generer(tomme(), 3, 2400))
  const rows = retDag(dag)
  const valgt = rows[1][0].foodId
  rows[1][0] = retVare(rows[1][0], 'maxGrams', '250')
  rows[2].push({ foodId: FOODS.find(f => f.name === 'Kartofler kogte')?.id ?? FOODS[0].id, minGrams: '100', maxGrams: '300' })
  const skabelon = forslagSkabelon(rows, '4', true)
  assert.deepEqual(skabelon.map(m => m.name), ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad'])
  assert.deepEqual(skabelon[1].items.map(it => it.foodId), [valgt])
  assert.equal(skabelon[3].items.length, 1)
  assert.ok(skabelon.every(m => m.items.every(it => !('fraDag' in it))))
  // Uden valgt antal er "Ret denne dag" som før (2490): alle dagens varer følger med.
  assert.deepEqual(forslagSkabelon(rows, '', true).map(m => m.items.length), rows.map(items => items.length))
})
