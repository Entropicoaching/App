import test from 'node:test'
import assert from 'node:assert/strict'
import { FOODS } from './foedevarer/index.mjs'
import { generateGramPlan } from './generator/index.mjs'
import { portionSpaend } from './portioner.mjs'
import { hovedretVarer } from './maaltidsRegler.mjs'

// Ordre 4282 (Marc 15. dec. ca. 14:35: "oplever stadig der er urealtiske måltider fx 30g havregryn og 250ml mælk ...
// 250g skyr go 200g havgryn hvilket er meget svært at få end uden noget"). Fem opdigtede profiler (55 til 110 kg,
// 1.800 til 3.800 kcal), 4 til 6 måltider, Generér med tomme måltider og med coachens grød eller skyr og gryn.
// Fund: en vare under sin bund (normalt spænd eller hovedretsspænd) eller en tung kombination: to baser af samme slags
// (to kulhydratbaser, to proteinbaser eller to slags mejeri) eller mejeri med en kulhydratbase, over 400 g samlet, eller
// mere end tre fyldige baser i ét måltid. Ét stykke kød med én kulhydratbase er en almindelig hovedret og følger
// hovedretsspændet (4223).
const by = new Map(FOODS.map(food => [food.id, food]))
const id = name => FOODS.find(food => food.name === name).id
const KULHYDRAT = /^(?:Havregryn|Müsli|Ris kogt|Pasta kogt|Bulgur|Couscous|Quinoa|Kartofler|Søde kartofler|Linser|Kikærter|Rugbrød|Grovbrød|Franskbrød)/
const MEJERI = /^(?:Skyr|Græsk yoghurt|Yoghurt|Kvark|Hytteost)/
const KOED = /^(?:Kyllinge|Kalkun|Hakket|Bøf|Svinekød|Svinekam|Laks|Torsk|Tun|Tofu|Æg helt)/
const gruppe = name => KULHYDRAT.test(name) ? 'k' : MEJERI.test(name) ? 'm' : KOED.test(name) ? 'p' : null
const PROFILER = [[1800, 0.30, 0.40], [2300, 0.30, 0.45], [2800, 0.25, 0.50], [3300, 0.25, 0.45], [3800, 0.22, 0.50]]
const maal = ([kcal, pp, cp]) => {
  const protein = Math.round(kcal * pp / 4), carb = Math.round(kcal * cp / 4)
  return { kcal, protein, carb, fat: Math.round((kcal - protein * 4 - carb * 4) / 9) }
}
const NAVNE = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3']
const COACH = [null,
  [{ foodId: id('Havregryn'), minGrams: 30, maxGrams: 100 }, { foodId: id('Mælk letmælk'), minGrams: 250, maxGrams: 250 }],
  [{ foodId: id('Skyr naturel'), minGrams: 150, maxGrams: 300 }, { foodId: id('Havregryn'), minGrams: 30, maxGrams: 200 }]]

export function fund4282(p) {
  const ud = []
  for (const m of p.meals) {
    const navne = m.items.map(item => by.get(item.foodId).name), hoved = hovedretVarer(m.name, navne)
    m.items.forEach((item, k) => {
      const s = hoved[k]?.spaend ?? portionSpaend(navne[k])
      if (s && item.grams > 0 && item.grams < s.min - 1e-9) ud.push(`${m.name} ${navne[k]} ${item.grams} g under ${s.min} g`)
    })
    const baser = m.items.map((item, k) => ({ g: item.grams, gr: gruppe(navne[k]), navn: navne[k] })).filter(b => b.gr && b.g > 0)
    // Baser fylder sammen, når de er af samme slags, eller den ene er mejeri og den anden en kulhydratbase.
    const sammen = (a, b) => a.gr === b.gr || a.gr === 'm' && b.gr === 'k' || a.gr === 'k' && b.gr === 'm'
    for (const b of baser) {
      const tung = baser.filter(a => sammen(a, b)), sum = tung.reduce((s, a) => s + a.g, 0)
      if (tung.length > 1 && sum > 400) { ud.push(`${m.name} ${tung.map(a => `${a.navn} ${a.g} g`).join(' + ')} = ${sum} g`); break }
    }
    if (baser.length > 3) ud.push(`${m.name} ${baser.length} fyldige baser: ${baser.map(a => a.navn).join(', ')}`)
  }
  return ud
}

test('4282: fem profiler, ingen vare under bunden og ingen tung kombination over 400 g', () => {
  const alle = [], ramt = []
  for (const pr of PROFILER) for (const mc of [4, 5, 6]) for (const [ci, morgen] of COACH.entries()) {
    const p = generateGramPlan({ targets: maal(pr), mealCount: mc,
      meals: NAVNE.slice(0, mc).map((name, i) => ({ id: 'm' + i, name, items: name === 'Morgenmad' && morgen ? morgen : [] })) })
    // 4289: ved 3.800 kcal holdes det valgte antal maaltider, og dagen ligger hellere lidt under maalet (kcal hoejst 12 % under).
    ramt.push(p.status === 'matched' || pr[0] === 3800 && p.deviation.kcal.percent >= -12 ? 'matched' : p.status)
    for (const f of fund4282(p)) alle.push(`${pr[0]}/${mc}/${ci}: ${f}`)
  }
  assert.deepEqual(alle, [])
  assert.ok(ramt.every(s => s === 'matched'), ramt.join(','))
})

test('4282: basePlads', async () => {
  const { basePlads, basisSlags } = await import('./maaltidsRegler.mjs')
  assert.equal(basePlads([{ name: 'Laks fersk', maxGrams: 220 }, { name: 'Linser kogte', maxGrams: 205 }], 'Æg helt'), 180)
  assert.equal(basePlads([{ name: 'Laks fersk', maxGrams: 220 }, { name: 'Linser kogte', maxGrams: 205 }], 'Hytteost'), 195)
  assert.equal(basePlads([{ name: 'Skyr naturel', maxGrams: 200 }, { name: 'Havregryn', maxGrams: 70 }], 'Hytteost'), 130)
  assert.equal(basePlads([{ name: 'Skyr naturel', maxGrams: 250 }], 'Havregryn'), 150)
  assert.equal(basePlads([{ name: 'Kyllingebryst', maxGrams: 250 }], 'Ris kogt'), Infinity)
  assert.equal(basePlads([{ name: 'Laks fersk', maxGrams: 220 }], 'Banan'), Infinity)
  assert.equal(basePlads([{ name: 'Laks fersk', maxGrams: 150 }, { name: 'Linser kogte', maxGrams: 100 }, { name: 'Hytteost', maxGrams: 80 }], 'Æg helt'), 0)
  assert.equal(basisSlags('Mandler'), null)
})
