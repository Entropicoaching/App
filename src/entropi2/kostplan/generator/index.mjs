import { FOODS } from '../foedevarer/catalog.mjs'
import { calculateMeals } from '../foedevarer.mjs'
import { solvePortions } from './solver.mjs'
import { juster } from './planMaal.mjs'
import { suggestFoodItems } from './suggestions.mjs'
import { udvidVedHoejeMaal, holdMellemmaaltidLoft, fyldHovedmaaltider } from './hoejeMaal.mjs'
import { tilpasLaveMaal } from './laveMaal.mjs'
import { maaltidsLoft, maaltidsType, erSnack, erHovedmaaltid, mellemmaaltidLoft, hovedmaaltidMin, snackMaxGram,
  hovedretVarer, fordelLoft, HOVEDMAALTID_ANDEL } from '../maaltidsRegler.mjs'

const KEYS = ['kcal', 'protein', 'carb', 'fat']
const NUTRIENTS = ['energyKcal', 'proteinG', 'carbohydrateG', 'fatG']
const catalog = new Map(FOODS.map(food => [food.id, food]))
const amount = (value, max) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
const text = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200
export const GENERATOR_POLICY = Object.freeze({
  version: 'gramplan-v1', stepGrams: 5, maxMeals: 8, maxItemsPerMeal: 12, maxItems: 64,
  maxPortionGrams: 1000, relativeTolerance: 0.05,
  absoluteTolerance: Object.freeze({ kcal: 50, protein: 5, carb: 10, fat: 3 }),
})

const toleranceFor = target => Object.fromEntries(KEYS.map(key => [key,
  Math.max(GENERATOR_POLICY.absoluteTolerance[key], target[key] * GENERATOR_POLICY.relativeTolerance)]))
// 4227: summen af afvigelserne ud over tolerancen, målt i tolerancer (0 = rammer alle fire mål).
const fejlSum = (rows, grams, target, tolerance) => KEYS.reduce((sum, key, k) => sum + Math.max(0,
  Math.abs(rows.reduce((total, row, i) => total + row.macros[k] * grams[i] / 100, 0) - target[key]) - tolerance[key]) / tolerance[key], 0)
// 4224: løserens afvigelse ud over tolerancen, summeret i tolerancer (0 = rammer alle fire mål), uden prioriteter
// og efterjustering. 4227: hovedmaaltider (måltidsindeks) under en femtedel af dagen tæller med, én tolerance pr.
// manglende kcal-tolerance, så laveMaal.mjs også vælger ændringer, der giver hovedmåltiderne plads.
function afvigelse(rows, target, hovedmaaltider = []) {
  const tolerance = toleranceFor(target)
  const grams = solvePortions(rows, KEYS.map(key => target[key]), KEYS.map(key => tolerance[key]))
  return fejlSum(rows, grams, target, tolerance) + hovedmaaltider.reduce((sum, mi) => sum + Math.max(0, hovedmaaltidMin(target.kcal)
    - rows.reduce((total, row, i) => total + (row.mealIndex === mi ? row.macros[0] * grams[i] / 100 : 0), 0)) / tolerance.kcal, 0)
}

/** Pure draft generator. Bounds are explicit editorial choices, never nutrition data. */
// 4227: måltidsreglerne lægges først på alle måltider, og foreslåede frokoster og aftensmåltider får hovedretsspændet.
// Rammer dagen så ikke alle fire mål, prøves de mildere trin: coachens egne varer med deres egne grænser (som før 4227),
// og derefter forslag uden hovedretsspændet (ved lave mål giver 125 g kød i hvert hovedmåltid for meget protein).
// Gramloftet, mellemmåltidets loft og 250 g mejeri gælder altid de foreslåede måltider. Første plan, der rammer, vælges;
// ellers den, der rammer bedst.
const TRIN = Object.freeze([{ coach: true, hovedret: true }, { coach: false, hovedret: true }, { coach: false, hovedret: false }])
export function generateGramPlan(input) {
  const fejl = plan => plan.status === 'no-plan' ? Infinity
    : KEYS.reduce((sum, key) => sum + Math.max(0, Math.abs(plan.deviation[key].delta) - plan.tolerance[key]) / plan.tolerance[key], 0)
  const harCoachVarer = Array.isArray(input?.meals) && Array.from(input.meals).some(meal => meal?.items?.length)
  let bedst = null
  for (const trin of TRIN) {
    if (!trin.coach && trin.hovedret && !harCoachVarer) continue
    const plan = generer(input, trin)
    if (plan.status === 'matched') return plan
    if (!bedst || fejl(plan) < fejl(bedst) - 1e-9) bedst = plan
  }
  return bedst
}

function generer(input, trin) {
  const { targets, mealCount, meals, prioritizedFoodIds = [], availableFoodIds } = input ?? {}
  if (!targets || KEYS.some(key => !amount(targets[key], key === 'kcal' ? 100000 : 10000)) || targets.kcal === 0) {
    throw new TypeError('Dagens mål kræver kendte tal: kcal, protein, carb og fat')
  }
  if (!Number.isInteger(mealCount) || mealCount < 1 || mealCount > GENERATOR_POLICY.maxMeals
    || !Array.isArray(meals) || meals.length !== mealCount) throw new TypeError('Antal måltider skal svare til 1–8 måltider')
  if (availableFoodIds !== undefined && (!Array.isArray(availableFoodIds)
    || availableFoodIds.length > FOODS.length || new Set(availableFoodIds).size !== availableFoodIds.length
    || Array.from(availableFoodIds).some(id => !catalog.has(id)))) throw new TypeError('Tilgængelige fødevarer kræver unikke katalog-id’er')
  const available = availableFoodIds === undefined ? null : new Set(availableFoodIds)
  const suggestionFoods = FOODS.filter(food => !available || available.has(food.id))
  // Count all explicit choices first, including later meals, so automatic
  // choices can vary around them without replacing any coach selection.
  const usage = new Map()
  for (const meal of meals) if (Array.isArray(meal?.items)) for (const item of meal.items) {
    if (catalog.has(item?.foodId)) usage.set(item.foodId, (usage.get(item.foodId) ?? 0) + 1)
  }
  const ids = new Set(), selected = new Set(), rows = [], foreslaaet = new Set()
  // 4227: foreslåede frokoster og aftensmåltider får hovedretsspændet til første protein og kulhydrat, som i lav-uge.
  const foreslaa = mealName => {
    const items = suggestFoodItems(suggestionFoods, targets, { mealName, usage })
    const hoved = hovedretVarer(mealName, items.map(item => catalog.get(item.foodId)?.name))
    return items.map((item, i) => hoved[i] && trin.hovedret ? { ...item, minGrams: Math.ceil(hoved[i].spaend.min / 5) * 5,
      maxGrams: Math.floor(hoved[i].spaend.max / 5) * 5, rolle: hoved[i].rolle } : item)
  }
  const lavRaekke = (item, mealIndex, seen, suggested) => {
    const food = catalog.get(item?.foodId)
    if (!food || seen.has(food.id)) throw new TypeError('Vælg et kendt katalog-id én gang pr. måltid')
    seen.add(food.id); selected.add(food.id)
    if (suggested) usage.set(food.id, (usage.get(food.id) ?? 0) + 1)
    const { minGrams, maxGrams } = item
    if (!amount(minGrams, 1000) || !amount(maxGrams, 1000) || minGrams < 5 || minGrams > maxGrams
      || minGrams % 5 || maxGrams % 5) throw new TypeError('Hver fødevare kræver min/max i trin på 5 g mellem 5 og 1000 g')
    const macros = NUTRIENTS.map(key => food.nutrientsPer100g[key])
    if (macros.some(value => !amount(value, 10000))) throw new TypeError('Fødevaren mangler kendte makroer pr. 100 g')
    return { food, foodId: food.id, mealIndex, minGrams, maxGrams, macros, priority: 0, rolle: item.rolle ?? null }
  }
  const normalizedMeals = Array.from(meals, (meal, mealIndex) => {
    if (!text(meal?.id) || ids.has(meal.id) || !text(meal.name) || !Array.isArray(meal.items)
      || meal.items.length > GENERATOR_POLICY.maxItemsPerMeal) throw new TypeError('Måltid kræver unikt id, navn og højst 12 fødevarer')
    ids.add(meal.id)
    const seen = new Set()
    const suggested = meal.items.length ? null : foreslaa(meal.name)
    if (suggested?.length) foreslaaet.add(mealIndex)
    Array.from(suggested ?? meal.items, item => rows.push(lavRaekke(item, mealIndex, seen, suggested)))
    return { id: meal.id, name: meal.name.trim(), items: [] }
  })
  const tilfoejRaekke = (item, mealIndex) => lavRaekke(item, mealIndex, new Set(rows.filter(row => row.mealIndex === mealIndex).map(row => row.foodId)), true)
  const navn = mealIndex => normalizedMeals[mealIndex].name
  // 4224: ved lave mål bygges de foreslåede måltider om (frugt, nødder, uden stivelse), før planen opgives som infeasible.
  // 4227: måltidsreglerne fra maaltidsRegler.mjs (samme som lav-uge) gælder alle måltider med et kendt navn, også
  // coachens egne varer: mellemmåltidet højst en fjerdedel af dagen og hytteost, kvark og skyr højst 250 g, og måltidet
  // højst sit loft i gram. Grænserne skrues kun ned til varens mindste portion.
  // Reglernes egen nedskæring gives tilbage, før de lægges på igen, så et loft fra et måltid, der siden har mistet en
  // vare (laveMaal.mjs), ikke bliver hængende.
  // Antallet tælles på coachens måltider; ekstra mellemmåltider fra hoejeMaal.mjs gør ikke loftet mindre.
  const antalHoved = meals.filter(meal => erHovedmaaltid(meal?.name)).length, antalSnacks = meals.filter(meal => erSnack(meal?.name)).length
  const snackLoft = () => mellemmaaltidLoft(targets.kcal, antalHoved, antalSnacks)
  const holdRegler = () => {
    holdMellemmaaltidLoft({ rows, foreslaaet, target: targets, navn, snackLoft })
    for (const [mi, meal] of normalizedMeals.entries()) {
      if (!maaltidsType(meal.name) || !trin.coach && !foreslaaet.has(mi)) continue
      const mine = rows.filter(row => row.mealIndex === mi)
      for (const row of mine) if (row.reglerMax !== undefined && row.maxGrams === row.reglerMax) row.maxGrams = row.reglerFoer
      const ny = mine.map(row => row.maxGrams)
      if (erSnack(meal.name)) mine.forEach((row, k) => {
        const snackMax = snackMaxGram(row.food.name)
        if (snackMax && ny[k] > snackMax) { ny[k] = Math.max(row.minGrams, snackMax); row.minGrams = Math.min(row.minGrams, snackMax) }
      })
      if (erSnack(meal.name) && !foreslaaet.has(mi)) {
        const f = snackLoft() / mine.reduce((sum, row, k) => sum + row.macros[0] * ny[k] / 100, 0)
        if (f < 1) mine.forEach((row, k) => { ny[k] = Math.max(row.minGrams, Math.floor(ny[k] * f / 5) * 5) })
      }
      const max = fordelLoft(mine.map((row, k) => ({ minGrams: row.minGrams, maxGrams: ny[k], rolle: row.rolle,
        kcal100: row.macros[0], protein100: row.macros[1], drikke: /mælk/i.test(row.food.name) })),
      maaltidsLoft(meal.name, targets.kcal, normalizedMeals.length))
      mine.forEach((row, k) => {
        if (max[k] < row.maxGrams) { row.reglerFoer = row.maxGrams; row.maxGrams = row.reglerMax = max[k] } else delete row.reglerMax
      })
    }
  }
  holdRegler()
  const tilpas = () => tilpasLaveMaal({ rows, foreslaaet, target: targets, foods: suggestionFoods, navn, lavRaekke: tilfoejRaekke,
    afvigelse: () => { holdRegler(); return afvigelse(rows, targets, normalizedMeals.map((_, mi) => mi).filter(mi => erHovedmaaltid(navn(mi)))) } })
  tilpas()
  // 4223: ved høje mål får de foreslåede måltider tilbehør eller et ekstra mellemmåltid i stedet for at stå på
  // varernes højeste portion; coachens egne valg ændres ikke. 4224: foreslåede mellemmåltider har eget loft.
  udvidVedHoejeMaal({ rows, foreslaaet, target: targets, foods: suggestionFoods, maxItems: GENERATOR_POLICY.maxItems,
    navn, lavRaekke: tilfoejRaekke, regler: holdRegler, snackLoft,
    gramLoft: mi => maaltidsType(navn(mi)) ? maaltidsLoft(navn(mi), targets.kcal, normalizedMeals.length) : Infinity,
    nytMaaltid: () => {
      if (normalizedMeals.length >= GENERATOR_POLICY.maxMeals) return null
      let n = 2
      while (ids.has(`ekstra-${n}`)) n++
      // 4224: mangler dagen en aftensmad eller frokost, kommer den først (hovedmåltidets loft er højere end
      // mellemmåltidets); ellers det første ledige mellemmåltidsnavn, så der ikke står "Mellemmåltid 2" alene.
      const brugt = new Set(normalizedMeals.map(meal => meal.name.toLocaleLowerCase('da-DK')))
      // Bruger coachen egne måltidsnavne, ved vi ikke, hvad der mangler; så kommer der kun mellemmåltider.
      const kendte = [...brugt].every(name => /^(?:morgenmad|frokost|aftensmad|mellemmåltid(?:\s+\d+)?)$/.test(name))
      const ledig = kendte ? ['Aftensmad', 'Frokost'].find(name => !brugt.has(name.toLocaleLowerCase('da-DK'))) : undefined
      let nr = 1
      while (brugt.has((nr === 1 ? 'Mellemmåltid' : `Mellemmåltid ${nr}`).toLocaleLowerCase('da-DK'))) nr++
      const mealIndex = normalizedMeals.length, seen = new Set()
      const name = ledig ?? (nr === 1 ? 'Mellemmåltid' : `Mellemmåltid ${nr}`)
      const suggested = foreslaa(name)
      if (!suggested.length || rows.length + suggested.length > GENERATOR_POLICY.maxItems) return null
      ids.add(`ekstra-${n}`)
      normalizedMeals.push({ id: `ekstra-${n}`, name, items: [] })
      for (const item of suggested) rows.push(lavRaekke(item, mealIndex, seen, true))
      return mealIndex
    } })
  const gramLoftFor = mi => maaltidsType(navn(mi)) ? maaltidsLoft(navn(mi), targets.kcal, normalizedMeals.length) : Infinity
  // 4227: foreslåede hovedmåltider, der ikke kan nå en femtedel af dagen, får tilbehør.
  fyldHovedmaaltider({ rows, foreslaaet, foods: suggestionFoods, lavRaekke: tilfoejRaekke, navn, erHoved: erHovedmaaltid,
    minKcal: hovedmaaltidMin(targets.kcal), gramLoft: gramLoftFor, maxItems: GENERATOR_POLICY.maxItems, regler: holdRegler })
  // 4227: et ekstra hovedmåltid fra hoejeMaal.mjs bringer sin mindste portion protein med; er dagen så trængt, bygges
  // de foreslåede måltider om igen (laveMaal.mjs gør intet, når mindsteportionerne har plads).
  tilpas()
  holdRegler()
  // Resultatet læser rækkerne i måltidernes rækkefølge, så tilbehør står under sit eget måltid.
  rows.sort((a, b) => a.mealIndex - b.mealIndex)
  if (rows.length > GENERATOR_POLICY.maxItems) throw new TypeError('Højst 64 fødevareportioner pr. dag')
  if (!Array.isArray(prioritizedFoodIds) || prioritizedFoodIds.length > selected.size
    || new Set(prioritizedFoodIds).size !== prioritizedFoodIds.length
    || Array.from(prioritizedFoodIds).some(id => !selected.has(id))) throw new TypeError('Prioriteter skal være unikke, valgte katalog-id’er')
  for (const row of rows) {
    const rank = prioritizedFoodIds.indexOf(row.foodId)
    row.priority = rank < 0 ? 0 : prioritizedFoodIds.length - rank
  }
  const target = Object.fromEntries(KEYS.map(key => [key, targets[key]]))
  const tolerance = toleranceFor(target)
  if (normalizedMeals.some((_, index) => !rows.some(row => row.mealIndex === index))) {
    return { policyVersion: GENERATOR_POLICY.version, status: 'no-plan', targets: target, tolerance,
      meals: [], totals: null, displayTotals: null, deviation: null, bounds: null,
      message: 'Der er ingen tilgængelige prioriterede fødevarer til et tomt måltid. Vælg fødevarer og portionsgrænser. Der er endnu ingen gramplan.' }
  }
  const udenfor = (key, k, g) => Math.abs(rows.reduce((sum, row, i) => sum + row.macros[k] * g[i] / 100, 0) - target[key]) > tolerance[key]
  const faerdig = g => !udenfor('kcal', 0, g) && !udenfor('protein', 1, g)
  // Ordre 3227: en justering må ikke skubbe fedt eller kulhydrat ud af deres tolerance (ukendt er ikke nul, se amount()).
  const alleInde = g => faerdig(g) && !udenfor('carb', 2, g) && !udenfor('fat', 3, g)
  // 4227: maalMaaltider er hovedmåltider, der skal op på en femtedel af dagen; de bliver ekstra mål for løseren (kcal i
  // måltidet), så løseren selv vælger, hvilke varer i måltidet der vokser, og dagens fire mål stadig vejer.
  const maaltidMaal = Math.round(target.kcal * (HOVEDMAALTID_ANDEL + 0.01))
  const loes = (maalMaaltider = []) => {
    const ekstra = rows.map(row => ({ ...row, macros: [...row.macros, ...maalMaaltider.map(mi => row.mealIndex === mi ? row.macros[0] : 0)] }))
    const solved = solvePortions(ekstra, [...KEYS.map(key => target[key]), ...maalMaaltider.map(() => maaltidMaal)],
      [...KEYS.map(key => tolerance[key]), ...maalMaaltider.map(() => maaltidMaal * GENERATOR_POLICY.relativeTolerance)])
    // Ordre 1176: kun portioner flyttes (aldrig varer), inden for coachens min/max, så kcal og protein ender inden for 5 %.
    const poster = rows.map((row, i) => ({ grams: solved[i], kcal100: row.macros[0], protein100: row.macros[1],
      min: row.minGrams, max: row.maxGrams }))
    // Tolerancen er max(5 %, absolut grænse), så realistiske dage ligger inden for 5 %. Justeringen bruges kun, når den
    // faktisk får begge inden for tolerancen; ellers beholdes søgningens bedste gitterpunkt.
    const justeret = faerdig(solved) ? null : juster(poster, { kcal: target.kcal, protein: target.protein }, undefined, GENERATOR_POLICY.stepGrams)
    return justeret && alleInde(justeret) ? justeret : solved
  }
  let grams = loes()
  // 4227: et hovedmåltid under en femtedel af dagen bliver et ekstra mål, og planen løses igen. Måltidsloftet i gram kan
  // have skåret de højeste portioner ned; måltidets varer må gå op til deres egen højeste portion, så længe måltidet
  // holder sig under loftet i gram. Resultatet beholdes kun, når dagens fire mål rammes lige så godt.
  const maaltidKcal = (mi, g) => rows.reduce((sum, row, i) => sum + (row.mealIndex === mi ? row.macros[0] * g[i] / 100 : 0), 0)
  const lav = g => normalizedMeals.map((meal, mi) => mi).filter(mi => erHovedmaaltid(navn(mi)) && maaltidKcal(mi, g) < hovedmaaltidMin(target.kcal))
  // Første løsning med måltidsmålet viser, hvilke varer i måltidet der skal vokse; de gram bliver måltidets mindste
  // portioner (en nedre grænse, ikke et loft), og dagen løses igen med kun de fire mål.
  for (let runde = 0; runde < 4; runde++) {
    const nye = lav(grams)
    if (!nye.length) break
    const foer = rows.map(row => [row.minGrams, row.maxGrams])
    for (const mi of nye) {
      const mine = rows.filter(row => row.mealIndex === mi)
      const max = fordelLoft(mine.map(row => ({ minGrams: row.minGrams, maxGrams: row.reglerMax === row.maxGrams ? row.reglerFoer : row.maxGrams,
        rolle: row.rolle, kcal100: row.macros[0], protein100: row.macros[1], drikke: /mælk/i.test(row.food.name) })),
      maaltidsLoft(navn(mi), target.kcal, normalizedMeals.length))
      mine.forEach((row, k) => { row.maxGrams = Math.max(row.maxGrams, max[k]) })
    }
    const vejledt = loes(nye)
    rows.forEach((row, i) => { if (nye.includes(row.mealIndex)) row.minGrams = Math.max(row.minGrams, Math.min(row.maxGrams, Math.floor(vejledt[i] / 5) * 5)) })
    const nyt = loes()
    if (fejlSum(rows, nyt, target, tolerance) > fejlSum(rows, grams, target, tolerance) + 1e-9 || nye.some(mi => maaltidKcal(mi, nyt) < maaltidKcal(mi, grams))) {
      rows.forEach((row, i) => { [row.minGrams, row.maxGrams] = foer[i] })
      break
    }
    grams = nyt
  }
  const totals = Object.fromEntries(KEYS.map((key, k) => [key,
    rows.reduce((sum, row, i) => sum + row.macros[k] * grams[i] / 100, 0)]))
  const deviation = Object.fromEntries(KEYS.map(key => {
    const delta = totals[key] - target[key]
    return [key, { delta, percent: target[key] === 0 ? null : delta / target[key] * 100,
      withinTolerance: Math.abs(delta) <= tolerance[key] + 1e-9 }]
  }))
  const bounds = Object.fromEntries(KEYS.map((key, k) => {
    const min = rows.reduce((sum, row) => sum + row.macros[k] * row.minGrams / 100, 0)
    const max = rows.reduce((sum, row) => sum + row.macros[k] * row.maxGrams / 100, 0)
    return [key, { min, max, excludesTarget: target[key] < min - tolerance[key] - 1e-9
      || target[key] > max + tolerance[key] + 1e-9 }]
  }))
  rows.forEach((row, i) => normalizedMeals[row.mealIndex].items.push({
    food: { name: row.food.name, ...Object.fromEntries(KEYS.map((key, k) => [key + '100', row.macros[k]])) },
    grams: grams[i],
  }))
  const calculated = calculateMeals(normalizedMeals)
  let offset = 0
  const resultMeals = calculated.meals.map(meal => ({ ...meal, items: meal.items.map(item => {
    const row = rows[offset++]
    return { ...item, foodId: row.foodId, preparation: row.food.preparation, source: { ...row.food.source },
      minGrams: row.minGrams, maxGrams: row.maxGrams,
      ...(row.food.prioritetBegrundelse ? { prioritet: row.food.prioritet, prioritetBegrundelse: row.food.prioritetBegrundelse } : {}) }
  }) }))
  const met = KEYS.every(key => deviation[key].withinTolerance)
  const status = met ? 'matched' : KEYS.some(key => bounds[key].excludesTarget) ? 'infeasible' : 'unmet'
  return { policyVersion: GENERATOR_POLICY.version, status, targets: target, tolerance, meals: resultMeals,
    totals, displayTotals: calculated.totals, deviation, bounds,
    message: met ? 'Planen rammer alle fire mål inden for den viste tolerance. Gennemgå portionerne.'
      : status === 'infeasible' ? 'Målet kan ikke nås inden for tolerancen med de valgte fødevarer og portionsgrænser. Se afvigelserne; vælg andre fødevarer eller grænser.'
        : 'Der blev ikke fundet en plan inden for tolerancen. Se afvigelserne; prøv andre fødevarer eller portionsgrænser. Søgningen beviser ikke, at målet er umuligt.' }
}
