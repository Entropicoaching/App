import { graenserFor } from './suggestions.mjs'

// Ordre 4224 (Marc 15. dec.: "oplever stadig der er urealtiske måltider"): ved lave mål (fx 1.400 kcal på fem
// måltider) gav hvert foreslået mellemmåltid skyr 150 g, så mindsteportionerne alene gav mere protein end dagens mål,
// og Generér endte i "infeasible". Nu bliver et foreslået mellemmåltid til et stykke frugt, før planen opgives. Ingen
// vare kommer under sin normale mindsteportion, og coachens egne varer røres ikke.
const KEYS = ['kcal', 'protein', 'carb', 'fat']
// Frugt til et lille mellemmåltid, skiftevis (redaktionelt valg, samme varer som tilbehøret i hoejeMaal.mjs).
const FRUGT = ['Æble', 'Banan']
const NOEDDER = 'Mandler'
const OLIE = 'Olivenolie'
// Andel af proteinmålet, som mindsteportionerne skal fylde, før mellemmåltiderne bygges om.
const TRAENGT = 0.75

export const erMellemmaaltid = name => /^mellemmåltid(?:\s+\d+)?$/i.test(String(name ?? '').trim())

// rows: generatorens rækker (ændres). foreslaaet: indeks på måltider med generatorens egne varer.
// navn(mealIndex) giver måltidets navn; lavRaekke({ foodId, minGrams, maxGrams }, mealIndex) bygger en række;
// rammer() siger, om løseren rammer alle fire mål med rækkerne, som de står nu.
export function tilpasLaveMaal({ rows, foreslaaet, target, foods, navn, lavRaekke, rammer }) {
  const byName = new Map(foods.map(food => [food.name, food]))
  const frugt = FRUGT.map(name => byName.get(name)).filter(Boolean), noedder = byName.get(NOEDDER)
  const olie = byName.get(OLIE)
  const minimum = () => KEYS.map((_, k) => rows.reduce((sum, row) => sum + row.macros[k] * row.minGrams / 100, 0))
  const umulig = () => minimum().some((value, k) => value > target[KEYS[k]])
  // Kun når mindsteportionerne alene fylder det meste af proteinmålet (lave mål); høje mål klarer hoejeMaal.mjs.
  if (!frugt.length || minimum()[1] < TRAENGT * target.protein || rammer()) return
  const foer = rows.slice()
  // Senere mellemmåltider først, så det første mellemmåltid beholder sin skyr længst.
  const mellem = [...foreslaaet].filter(mi => erMellemmaaltid(navn(mi))).sort((a, b) => b - a)
  const ombygget = []
  for (const mi of mellem) {
    const mine = rows.filter(row => row.mealIndex === mi)
    // Kun et mellemmåltid med en proteinrig vare (fx skyr) bliver til frugt.
    if (!mine.some(row => row.macros[1] >= 8)) continue
    for (const row of mine) rows.splice(rows.indexOf(row), 1)
    const food = frugt[ombygget.length % frugt.length]
    rows.push(lavRaekke({ foodId: food.id, ...graenserFor(food) }, mi))
    ombygget.push(mi)
    if (rammer()) return
  }
  // Mangler der så fedt, får frugten en lille håndfuld nødder.
  if (noedder) for (const mi of ombygget) {
    rows.push(lavRaekke({ foodId: noedder.id, ...graenserFor(noedder) }, mi))
    if (rammer()) return
  }
  // Er dagen stadig for mager (kun laksen giver fedt), får et foreslået hovedmåltid lidt olivenolie.
  if (olie) for (const mi of [...foreslaaet].filter(mi => /^(aftensmad|frokost)$/i.test(String(navn(mi)).trim())).sort((a, b) => b - a)) {
    if (rows.some(row => row.mealIndex === mi && row.food === olie)) continue
    rows.push(lavRaekke({ foodId: olie.id, ...graenserFor(olie) }, mi))
    if (rammer()) return
  }
  // Ramte løseren stadig ikke: kan planen nås med frugten, beholdes den; ellers de oprindelige mellemmåltider,
  // hvis de kunne nås.
  if (!umulig()) return
  const nu = rows.slice()
  rows.length = 0
  rows.push(...foer)
  if (umulig()) { rows.length = 0; rows.push(...nu) }
}
