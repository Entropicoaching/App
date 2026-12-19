import { graenserFor } from './suggestions.mjs'

// Ordre 4224 (Marc 15. dec.: "oplever stadig der er urealtiske måltider"): ved lave mål (fx 1.400 kcal på fem
// måltider) gav hvert foreslået mellemmåltid skyr 150 g, og hovedmåltidernes mindsteportioner gav alene mere protein
// eller kulhydrat end dagens mål, så Generér endte i "infeasible". Nu prøves små, realistiske ændringer af de
// foreslåede måltider, én ad gangen, og den, der bringer dagen tættest på målet, beholdes: et mellemmåltid bliver til
// frugt, nødder, hytteost eller skyr, et hovedmåltid mister sit stivelsestilbehør (fx laks og broccoli uden linser)
// eller får lidt olivenolie. Ingen vare kommer under sin normale mindsteportion, og coachens egne varer røres ikke.
const KEYS = ['kcal', 'protein', 'carb', 'fat']
// Redaktionelle valg, samme varer som generatorens forslag og tilbehøret i hoejeMaal.mjs.
const MELLEM = [['Æble'], ['Banan'], ['Mandler'], ['Hytteost'], ['Skyr naturel'], ['Æble', 'Mandler']]
const STIVELSE = ['Ris kogt', 'Linser kogte', 'Havregryn']
const OLIE = 'Olivenolie'
// Andel af et mål, som mindsteportionerne skal fylde, før måltiderne bygges om (lave mål); høje mål klarer hoejeMaal.mjs.
const TRAENGT = 0.75
const MAKS_SKRIDT = 8

export const erMellemmaaltid = name => /^mellemmåltid(?:\s+\d+)?$/i.test(String(name ?? '').trim())
const erHovedmaaltid = name => /^(?:morgenmad|frokost|aftensmad)$/i.test(String(name ?? '').trim())

// rows: generatorens rækker (ændres). foreslaaet: indeks på måltider med generatorens egne varer.
// navn(mealIndex) giver måltidets navn; lavRaekke({ foodId, minGrams, maxGrams }, mealIndex) bygger en række;
// afvigelse() giver løserens samlede afvigelse ud over tolerancen med rækkerne, som de står nu (0 = rammer).
// 4431: aften (Generér uden coachens valg af antal): aftensmaden beholder sin stivelse, så høj kulhydrat ved lave mål
// kan ligge efter kl. 16; morgenmad og frokost kan stadig miste deres.
export function tilpasLaveMaal({ rows, foreslaaet, target, foods, navn, lavRaekke, afvigelse, aften = false }) {
  const byName = new Map(foods.map(food => [food.name, food]))
  const minimum = () => KEYS.map((_, k) => rows.reduce((sum, row) => sum + row.macros[k] * row.minGrams / 100, 0))
  const traengt = () => minimum().some((value, k) => value > TRAENGT * target[KEYS[k]])
  const umulig = () => minimum().some((value, k) => value > target[KEYS[k]])
  const score = () => afvigelse() + (umulig() ? 1000 : 0)
  if (!foreslaaet.size || !traengt()) return
  let bedst = score()
  const mine = mi => rows.filter(row => row.mealIndex === mi)
  const ny = (name, mi) => { const food = byName.get(name); return lavRaekke({ foodId: food.id, ...graenserFor(food) }, mi) }
  // Hvert skridt er en funktion, der ændrer rows. Senere måltider først, så ved lige gode skridt beholder de
  // første måltider deres varer.
  const skridt = () => [...foreslaaet].sort((a, b) => b - a).flatMap(mi => {
    const nu = mine(mi), har = name => nu.some(row => row.food.name === name)
    if (erMellemmaaltid(navn(mi))) return MELLEM
      .filter(navne => navne.every(name => byName.has(name)) && !(navne.length === nu.length && navne.every(har)))
      .map(navne => () => { for (const row of nu) rows.splice(rows.indexOf(row), 1); for (const name of navne) rows.push(ny(name, mi)) })
    if (!erHovedmaaltid(navn(mi))) return []
    const behold = aften && /^aftensmad$/i.test(navn(mi).trim())
    return [...STIVELSE.filter(name => !behold && har(name) && nu.length > 1)
      .map(name => () => { rows.splice(rows.indexOf(nu.find(row => row.food.name === name)), 1) }),
    ...(byName.has(OLIE) && !har(OLIE) && /^(?:frokost|aftensmad)$/i.test(navn(mi).trim()) ? [() => { rows.push(ny(OLIE, mi)) }] : [])]
  })
  const tilbage = foer => { rows.length = 0; rows.push(...foer) }
  for (let n = 0; n < MAKS_SKRIDT && bedst > 0; n++) {
    const foer = rows.slice()
    let valgt = null
    for (const [i, goer] of skridt().entries()) {
      goer()
      const s = score()
      if (s < bedst - 1e-9) { bedst = s; valgt = [i] }
      tilbage(foer)
    }
    // Hjælper intet enkelt skridt, prøves to i træk (fx skyr til frugt og stivelse væk), før søgningen stopper.
    if (!valgt) for (const [i, goer] of skridt().entries()) {
      goer()
      const mellem = rows.slice()
      for (const [j, goer2] of skridt().entries()) {
        goer2()
        const s = score()
        if (s < bedst - 1e-9) { bedst = s; valgt = [i, j] }
        tilbage(mellem)
      }
      tilbage(foer)
    }
    if (!valgt) return
    skridt()[valgt[0]]()
    if (valgt[1] !== undefined) skridt()[valgt[1]]()
  }
}
