import { FOODS } from '../foedevarer/catalog.mjs'
import { calculateMeals } from '../foedevarer.mjs'
import { solvePortions } from './solver.mjs'
import { juster } from './planMaal.mjs'
import { suggestFoodItems, graenserFor } from './suggestions.mjs'
import { udvidVedHoejeMaal, holdMellemmaaltidLoft, fyldHovedmaaltider, NOEDDER, NOEDDER_MAX_GRAM, BAELG, BAELG_MAX_GRAM } from './hoejeMaal.mjs'
import { tilpasLaveMaal } from './laveMaal.mjs'
import { maaltidsLoft, maaltidsType, erSnack, erHovedmaaltid, mellemmaaltidLoft, hovedmaaltidMin, maksGramIMaaltid,
  hovedretVarer, fordelLoft, DAGMAALTID_ANDEL, DAG_SLUT_KL, maaltidsTider, parGraenser, maelkForhold, frugtAndel, FRUGT_ANDEL_MAX, basisSlags } from '../maaltidsRegler.mjs'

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

// 4348: hvor meget fedtet højst må ligge over målet, når kcal og protein går først (valgt antal, målet kan ikke nås).
const FEDT_OVER_MAX = 1.25
// 4417: dagmåltidernes mål prøves med 10 % og 25 % tolerance, først med proteinmål, så uden, og til sidst slet ikke
// (null), se loes i generer.
const DAGMAAL_TOLERANCE = Object.freeze([[0.10, true], [0.25, true], [0.10, false], [0.25, false], [null, false]])
const DAGMAAL_PROTEIN = 0.17
const AFTENSMAD_FYLD = 0.32
// 4431: uden coachens valg af antal (input.aften) mindst AFTEN_ANDEL af dagens kcal efter kl. 16. Det samlede mål for
// måltiderne før kl. 16 prøves med disse mål og tolerancer (andel af dagens kcal), se loes i generer; de sidste ligger
// tæt under 45 %, så kulhydrat og fedt har mere plads.
const AFTEN_ANDEL = 0.55
const FOER16_MAAL = Object.freeze([[0.40, 0.02], [0.40, 0.01], [0.43, 0.01], [0.44, 0.005]])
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
  return fejlSum(rows, grams, target, tolerance) + hovedmaaltider.reduce((sum, [mi, min]) => sum + Math.max(0, min
    - rows.reduce((total, row, i) => total + (row.mealIndex === mi ? row.macros[0] * grams[i] / 100 : 0), 0)) / tolerance.kcal, 0)
}

/** Pure draft generator. Bounds are explicit editorial choices, never nutrition data. */
// 4227: måltidsreglerne lægges først på alle måltider, og foreslåede frokoster og aftensmåltider får hovedretsspændet.
// Rammer dagen så ikke alle fire mål, prøves forslag uden hovedretsspændet (ved lave mål giver 125 g kød i hvert
// hovedmåltid for meget protein). 4261: trinnet med coachens egne varer uden måltidsloftet (som før 4227) er væk;
// måltidsloftet gælder på alle trin.
// Gramloftet, mellemmåltidets loft og 250 g mejeri gælder altid de foreslåede måltider. Første plan, der rammer, vælges;
// ellers den, der rammer bedst.
// 4245: har parringen skåret coachens egne varer ned (fx skyr og havregryn), og rammer dagen ikke, prøves først et trin,
// hvor resten lægges i et ekstra måltid i stedet for på én vare. ekstraMaaltid: false (lav-uge) springer trinnet over,
// fordi lav-uge selv stopper og nævner måltidet, der mangler en tættere vare.
const TRIN = Object.freeze([{ hovedret: true }, { hovedret: true, ekstra: true }, { hovedret: false }])
// 4289 (Marc 15. dec.: "oplever stadig der er urealtiske måltider"): Generér holder det valgte antal måltider, når planen
// rammer målet med det antal. Ved 3.700 til 3.800 kcal, hvor et ekstra måltid ellers kom som en rest på 60 g æg og 100 g
// banan, godtages også en plan, der ligger hellere lidt under målet (kcal højst 12 % og kulhydrat højst 20 % under,
// protein og fedt inden for tolerancen). Ellers prøves den gamle vej med et ekstra måltid (4223 og 4224).
const holderAntal = (plan, kcal) => plan.status === 'matched' || kcal >= 3700 && kcal <= 3800 && plan.status !== 'no-plan'
  && plan.deviation.kcal.percent >= -12 && plan.deviation.carb.percent >= -20
  && plan.deviation.protein.withinTolerance && plan.deviation.fat.withinTolerance

// 4298 (4295 KONTROL: 3.500 kcal med 4 valgte gav 6): har coachen valgt antallet (holdAntal: true, editorens valg 3 til
// 6), lægges der aldrig et ekstra måltid til. Mangler der kalorier, vokser portionerne i de valgte måltider inden for
// vareloftet (4261); kan målet ikke nås, beholdes antallet, og afvigelsen vises som i dag.
// 4431 (Marc 18. dec.: "backloade en del af kcal til om aftenen og ikke så meget om morgenen"; 4428: 12 af 72 dage under
// 55 % efter kl. 16): kun uden coachens valg af antal (aften: true fra antalTilGenerer). Holder planen aftenen under
// AFTEN_ANDEL af dagen, laves dagen igen med et mellemmåltid efter aftensmaden (kl. 20-21). Den bruges kun, når den når
// AFTEN_ANDEL, rammer kcal og protein mindst lige så godt og ikke falder i status (matched forbliver matched). Med valgt
// antal (aften mangler) er alt som før (4298).
const aftenAndel = plan => {
  if (!plan || plan.status === 'no-plan') return 1
  const tider = maaltidsTider(plan.meals.map(meal => meal.name))
  const kcal = plan.meals.map(meal => meal.items.reduce((sum, item) => sum + item.food.kcal100 * item.grams / 100, 0))
  const alt = kcal.reduce((sum, x) => sum + x, 0)
  return alt > 0 ? kcal.reduce((sum, x, mi) => sum + (tider[mi] && tider[mi].kl < DAG_SLUT_KL ? 0 : x), 0) / alt : 1
}
export function generateGramPlan(input) {
  const plan = genererPlan(input)
  const meals = input?.meals
  if (input?.aften !== true || aftenAndel(plan) >= AFTEN_ANDEL || !Array.isArray(meals) || meals.length >= GENERATOR_POLICY.maxMeals
    || !meals.some(meal => maaltidsType(meal?.name) === 'aftensmad')) return plan
  const brugt = new Set(meals.map(meal => String(meal?.name).toLocaleLowerCase('da-DK')))
  let nr = 1
  while (brugt.has((nr === 1 ? 'Mellemmåltid' : `Mellemmåltid ${nr}`).toLocaleLowerCase('da-DK'))) nr++
  const ids = new Set(meals.map(meal => meal?.id))
  let id = 'aften-4431'
  while (ids.has(id)) id += '-'
  const ny = genererPlan({ ...input, mealCount: meals.length + 1,
    meals: [...meals, { id, name: nr === 1 ? 'Mellemmåltid' : `Mellemmåltid ${nr}`, items: [] }] })
  const kp = p => ['kcal', 'protein'].reduce((sum, key) => sum + Math.max(0, Math.abs(p.deviation[key].delta) - p.tolerance[key]) / p.tolerance[key], 0)
  return ny.status !== 'no-plan' && (plan.status !== 'matched' || ny.status === 'matched') && aftenAndel(ny) >= AFTEN_ANDEL
    && kp(ny) <= kp(plan) + 1e-9 ? ny : plan
}
function genererPlan(input) {
  const fejl = plan => plan.status === 'no-plan' ? Infinity
    : KEYS.reduce((sum, key) => sum + Math.max(0, Math.abs(plan.deviation[key].delta) - plan.tolerance[key]) / plan.tolerance[key], 0)
  const valgt = input?.holdAntal === true
  // 4348 (4341 KONTROL: 92 af 1.560 planer uden for 7 % kcal og 10 % protein, 76 med 3 måltider og valgt antal): kan
  // det valgte antal ikke ramme alle fire mål, vælges den plan, der kommer nærmest kcal og protein, og først derefter den,
  // der rammer kulhydrat og fedt bedst (fedtets tolerance er kun ca. 3 g, så det vejede tungere end hundreder af kcal).
  const kp = plan => plan.status === 'no-plan' ? Infinity
    : ['kcal', 'protein'].reduce((sum, key) => sum + Math.max(0, Math.abs(plan.deviation[key].delta) - plan.tolerance[key]) / plan.tolerance[key], 0)
  const bedre = (a, b) => valgt ? kp(a) < kp(b) - 1e-9 || Math.abs(kp(a) - kp(b)) <= 1e-9 && fejl(a) < fejl(b) - 1e-9 : fejl(a) < fejl(b) - 1e-9
  let bedst = null
  for (const trin of TRIN) {
    if (trin.ekstra && (valgt || input?.ekstraMaaltid === false || !bedst?.parBegraenset)) continue
    if (!valgt && trin.hovedret && !trin.ekstra && input.meals?.every(meal => !meal?.items?.length)) {
      const holdt = genererUdenBaelg(input, trin, true)
      if (holdt.meals.length === input.mealCount && holderAntal(holdt, input.targets.kcal)) return holdt
    }
    const plan = genererUdenBaelg(input, trin, valgt)
    // 4304 (KONTROL 4298: 3.800 kcal, 30 % protein, 4 måltider 13 % under i kcal og 17 % i protein): rammer planen ikke
    // med det valgte antal, eller har den over 75 g nødder i et måltid, prøves tætte varer i almindelige portioner
    // (hoejeMaal.mjs). Den tætte plan vælges kun, når intet måltid kommer under en femtedel af snittet (4289), ingen
    // nødder er over 75 g, og den holder 4298's grænser (rammer, ligger inden for 4289's grænser eller står på loftet).
    // 4319: også når et måltid i den rammende plan er under en femtedel af snittet (fx 10 g mandler som mellemmåltid).
    const taet = valgt && (plan.status !== 'matched' || noedderOver(plan) || lilleMaaltid(plan)) ? genererUdenBaelg(input, trin, valgt, true) : null
    const brugTaet = taet && taet.status !== 'no-plan' && !lilleMaaltid(taet) && !noedderOver(taet) && godkendt(taet)
    if (brugTaet && taet.status === 'matched') return taet
    if (plan.status === 'matched') return brugTaet && lilleMaaltid(plan) ? taet : plan
    if (!bedst || bedre(plan, bedst)) bedst = plan
    if (brugTaet && (noedderOver(bedst) || bedre(taet, bedst))) bedst = taet
  }
  return bedst
}

// 4308 (KONTROL 4304: aftensmad med linser 350 g): har en plan over 250 g bælgfrugt i et foreslået måltid, laves den igen
// to veje: med bælgfrugterne højst 250 g fra start, og som før med bælgfrugten sat til 250 g til sidst og dagen løst
// igen. Den, der rammer bedst, bruges. Andre planer er som før (et lavere loft flytter ellers hele fordelingen).
const PARRET = /gryn|müsli|skyr|yoghurt|kvark|mælk/i
const baelgOver = plan => plan.status !== 'no-plan' && plan.meals.some(meal => meal.items.some(item => BAELG.test(item.food.name) && item.grams > BAELG_MAX_GRAM))
const genererUdenBaelg = (input, trin, hold, taet) => {
  const plan = generer(input, trin, hold, taet)
  if (!baelgOver(plan)) return plan
  const start = generer(input, trin, hold, taet, 'start'), slut = generer(input, trin, hold, taet, 'slut')
  return fejlAf(slut) < fejlAf(start) - 1e-9 ? slut : start
}
const fejlAf = plan => plan.status === 'no-plan' ? Infinity
  : KEYS.reduce((sum, key) => sum + Math.max(0, Math.abs(plan.deviation[key].delta) - plan.tolerance[key]) / plan.tolerance[key], 0)

const lilleMaaltid = plan => {
  const kcal = plan.meals.map(meal => meal.items.reduce((sum, item) => sum + item.food.kcal100 * item.grams / 100, 0))
  return kcal.some(k => k < kcal.reduce((a, b) => a + b, 0) / kcal.length / 5)
}

const godkendt = plan => plan.status === 'matched' || plan.status === 'infeasible'
  || plan.deviation.kcal.percent >= -12 && plan.deviation.carb.percent >= -20 && plan.deviation.protein.withinTolerance && plan.deviation.fat.withinTolerance
  || KEYS.some(key => plan.deviation[key].delta < -plan.tolerance[key] && plan.totals[key] >= plan.bounds[key].max - plan.tolerance[key])
const noedderOver = plan => plan.meals.some(meal => meal.items.reduce((sum, item) => sum + (NOEDDER.test(item.food.name) ? item.grams : 0), 0) > NOEDDER_MAX_GRAM)

function generer(input, trin, hold = false, taet = false, baelgLoft = null) {
  const valgt = input?.holdAntal === true, aftenValg = input?.aften === true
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
    // 4308: foreslåede bælgfrugter højst 250 g fra start (genererUdenBaelg); coachens egne varer røres ikke.
    const baelg = baelgLoft === 'start' && suggested && BAELG.test(food.name)
    const maxGrams = baelg ? Math.min(item.maxGrams, BAELG_MAX_GRAM) : item.maxGrams, minGrams = baelg ? Math.min(item.minGrams, maxGrams) : item.minGrams
    if (!amount(minGrams, 1000) || !amount(maxGrams, 1000) || minGrams < 5 || minGrams > maxGrams
      || minGrams % 5 || maxGrams % 5) throw new TypeError('Hver fødevare kræver min/max i trin på 5 g mellem 5 og 1000 g')
    const macros = NUTRIENTS.map(key => food.nutrientsPer100g[key])
    if (macros.some(value => !amount(value, 10000))) throw new TypeError('Fødevaren mangler kendte makroer pr. 100 g')
    return { food, foodId: food.id, mealIndex, minGrams, maxGrams, startMin: minGrams, macros, priority: 0, rolle: item.rolle ?? null }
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
      if (!maaltidsType(meal.name)) continue
      // 4245: vareloftet og parringen gælder på alle trin, også coachens egne varer.
      // 4261 (4223: "hytteost kan stadig blive 300 g som aftensnack"): måltidsloftet i gram og mellemmåltidets loft gælder
      // også på alle trin, så coachens Generér bruger samme måltidsloft som lav-uge.
      const mine = rows.filter(row => row.mealIndex === mi)
      for (const row of mine) if (row.reglerMax !== undefined && row.maxGrams === row.reglerMax) row.maxGrams = row.reglerFoer
      const ny = mine.map(row => row.maxGrams)
      // 4245: olie højst 15 g og hytteost og kvark højst 250 g i alle måltider, skyr 250 g i mellemmåltider.
      mine.forEach((row, k) => {
        const vareMax = maksGramIMaaltid(row.food.name, meal.name)
        if (vareMax && ny[k] > vareMax) { ny[k] = Math.max(row.minGrams, vareMax); row.minGrams = Math.min(row.minGrams, vareMax) }
        // 4282: et tilbehør, der er en fyldig base, beholder pladsen, det fik (højst 400 g baser, maaltidsRegler.mjs).
        if (row.baseLoft && ny[k] > row.baseLoft) ny[k] = Math.max(row.minGrams, row.baseLoft)
      })
      // 4245: parring (gryn ikke under deres mindste portion ved mælk eller skyr, mælk højst 3 gange grynene, skyr og gryn
      // højst 1,5 fulde portioner tilsammen). Mindsteportionen hæves varigt; loftet gives tilbage som de andre regler.
      parGraenser(mine.map((row, k) => ({ name: row.food.name, minGrams: row.minGrams, maxGrams: ny[k] }))).forEach((g, k) => {
        if (g.maxGrams < ny[k]) mine[k].parBegraenset = true
        mine[k].minGrams = g.minGrams; ny[k] = g.maxGrams; mine[k].hardMax = g.maxGrams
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
  // 4282: tilbehør, der er en fyldig base, holder måltidets baser på højst 400 g (maaltidsRegler.mjs). Ved mindst 3.900 kcal
  // og mindst 35 % protein kan proteinet ikke nå hovedmåltiderne på anden måde, og de faldt under en femtedel af dagen;
  // der gælder loftet ikke (4227 og 4245).
  // 4304: på den tætte vej (proteinpulver, æggehvider) gælder loftet altid.
  const baserLoft = taet || !(targets.kcal >= 3900 && targets.protein * 4 >= 0.35 * targets.kcal)
  // 4417: laveMaal.mjs vælger stadig varer efter femtedelsgulvet for alle hovedmåltider (hovedmaaltidMin uden navn);
  // med morgenmadens lavere gulv fik et sjette mellemmåltid ved 2.000 kcal kun 10 g mandler.
  const tilpas = () => tilpasLaveMaal({ rows, foreslaaet, target: targets, foods: suggestionFoods, navn, lavRaekke: tilfoejRaekke, aften: aftenValg,
    afvigelse: () => { holdRegler(); return afvigelse(rows, targets, normalizedMeals.map((_, mi) => mi).filter(mi => erHovedmaaltid(navn(mi))).map(mi => [mi, hovedmaaltidMin(targets.kcal)])) } })
  tilpas()
  // 4223: ved høje mål får de foreslåede måltider tilbehør eller et ekstra mellemmåltid i stedet for at stå på
  // varernes højeste portion; coachens egne valg ændres ikke. 4224: foreslåede mellemmåltider har eget loft.
  udvidVedHoejeMaal({ rows, foreslaaet, target: targets, foods: suggestionFoods, maxItems: GENERATOR_POLICY.maxItems,
    navn, lavRaekke: tilfoejRaekke, regler: holdRegler, snackLoft, parBegraenset: () => trin.ekstra === true && rows.some(row => row.parBegraenset), baserLoft, hold: valgt, antal: meals.length, taet,
    // 4341: coachens måltider, som parringen har skåret ned, kan få tilbehør, når antallet er valgt (hoejeMaal.mjs).
    parMaaltider: () => [...new Set(rows.filter(row => row.parBegraenset).map(row => row.mealIndex))],
    gramLoft: mi => maaltidsType(navn(mi)) ? maaltidsLoft(navn(mi), targets.kcal, normalizedMeals.length) : Infinity,
    nytMaaltid: () => {
      // 4289: det valgte antal måltider holdes (hold), og dagen ligger hellere lidt under målet end med et ekstra
      // minimåltid. En dag med kun coachens egne varer (4245) får stadig sit ekstra måltid, undtagen når coachen har
      // valgt antallet (4298).
      if (normalizedMeals.length >= GENERATOR_POLICY.maxMeals || (hold && (valgt || foreslaaet.size === meals.length) && normalizedMeals.length >= meals.length)) return null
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
      let suggested = foreslaa(name)
      // 4245 (KONTROL: skyr i seks måltider, ca. 1.100 g på en dag): et ekstra mellemmåltid tager den af skyr, hytteost og
      // æg, der er brugt mindst i dagen (som tilbehøret i hoejeMaal.mjs), i stedet for skyr hver gang.
      if (erSnack(name)) {
        const brugt = food => rows.filter(row => row.foodId === food.id).length
        const valg = ['Skyr naturel', 'Hytteost', 'Æg helt'].map(n => suggestionFoods.find(food => food.name === n)).filter(Boolean)
          .sort((a, b) => brugt(a) - brugt(b))[0]
        if (valg && suggested.length === 1) suggested = [{ foodId: valg.id, ...graenserFor(valg) }]
      }
      if (!suggested.length || rows.length + suggested.length > GENERATOR_POLICY.maxItems) return null
      ids.add(`ekstra-${n}`)
      normalizedMeals.push({ id: `ekstra-${n}`, name, items: [] })
      for (const item of suggested) rows.push(lavRaekke(item, mealIndex, seen, true))
      return mealIndex
    } })
  const gramLoftFor = mi => maaltidsType(navn(mi)) ? maaltidsLoft(navn(mi), targets.kcal, normalizedMeals.length) : Infinity
  // 4227: foreslåede hovedmåltider, der ikke kan nå en femtedel af dagen, får tilbehør. 4417: med valgt antal (Generérs
  // standard) fra 2.800 kcal bærer aftensmaden mere af dagen og får tilbehør, til den kan nå AFTENSMAD_FYLD af dagen (hold giver ingen
  // banan til fisk eller kød, 4319). De andre hovedmåltider fyldes som før til en femtedel (plads; dagmålene i loes
  // holder morgenmad og frokost små).
  const fyldMin = mi => valgt && targets.kcal >= 2800 && maaltidsType(navn(mi)) === 'aftensmad' ? Math.round(targets.kcal * AFTENSMAD_FYLD) : hovedmaaltidMin(targets.kcal)
  fyldHovedmaaltider({ rows, foreslaaet, foods: suggestionFoods, lavRaekke: tilfoejRaekke, navn, erHoved: erHovedmaaltid,
    minKcal: fyldMin, gramLoft: gramLoftFor, maxItems: GENERATOR_POLICY.maxItems, regler: holdRegler, target: targets, baserLoft, hold: valgt })
  // 4227: et ekstra hovedmåltid fra hoejeMaal.mjs bringer sin mindste portion protein med; er dagen så trængt, bygges
  // de foreslåede måltider om igen (laveMaal.mjs gør intet, når mindsteportionerne har plads).
  tilpas()
  // 4245: anden tilpasning kan have taget stivelsen fra et hovedmåltid; så fyldes det igen med tilbehør.
  fyldHovedmaaltider({ rows, foreslaaet, foods: suggestionFoods, lavRaekke: tilfoejRaekke, navn, erHoved: erHovedmaaltid,
    minKcal: fyldMin, gramLoft: gramLoftFor, maxItems: GENERATOR_POLICY.maxItems, regler: holdRegler, target: targets, baserLoft, hold: valgt })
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
  // 4417: kcal og protein inden for tolerancen, kulhydrat og fedt inden for to tolerancer (fedtets er kun ca. 3 g).
  const naesten = g => faerdig(g) && ['carb', 'fat'].every((key, j) => Math.abs(rows.reduce((sum, row, i) => sum + row.macros[2 + j] * g[i] / 100, 0) - target[key]) <= 2 * tolerance[key])
  // 4227: maalMaaltider er hovedmåltider, der skal op på en femtedel af dagen; de bliver ekstra mål for løseren (kcal i
  // måltidet), så løseren selv vælger, hvilke varer i måltidet der vokser, og dagens fire mål stadig vejer.
  // 4289: et foreslået mellemmåltid må heller ikke ende under en femtedel af gennemsnittet (kcal / antal måltider).
  const snackMin = () => target.kcal / normalizedMeals.length / 5
  const erForeslaaetSnack = mi => erSnack(navn(mi)) && foreslaaet.has(mi)
  const maaltidMaalFor = mi => erForeslaaetSnack(mi) ? Math.round(snackMin() * 1.1) : hovedmaaltidMin(target.kcal, navn(mi)) + Math.round(target.kcal * 0.01)
  const kpFejl = g => ['kcal', 'protein'].reduce((sum, key) => sum + Math.max(0, Math.abs(rows.reduce((s, row, i) => s + row.macros[KEYS.indexOf(key)] * g[i] / 100, 0) - target[key]) - tolerance[key]) / tolerance[key], 0)
  // 4417 (Marc 18. dec.: "backloade en del af kcal til om aftenen og ikke så meget om morgenen"): dagens første morgenmad
  // og frokost er altid ekstra mål for løseren (DAGMAALTID_ANDEL, ca. 16 og 22 % af dagen), så resten af dagen lægges
  // efter kl. 16. Et måltidsmål fra 4227 for samme måltid går forud. De to dagmåltider har også et proteinmål
  // (DAGMAAL_PROTEIN af dagens protein, ca. 0,34 g/kg ved 2 g/kg), så proteinet stadig spredes over mindst 3 måltider
  // med mindst 0,3 g/kg, når aftensmaden bliver større. Målene er bløde: de prøves i rækkefølgen i DAGMAAL_TOLERANCE, og
  // den første løsning med målene, der rammer alle fire dagsmål, bruges; dernæst den første, der rammer kcal og protein
  // med kulhydrat og fedt inden for to tolerancer (naesten); ellers løses dagen uden dem som før. Et foreslået
  // mellemmåltid under en femtedel af snittet (4289), som ikke er det uden målene, gør en løsning med målene ubrugelig.
  const dagMaal = ['morgenmad', 'frokost'].map(type => normalizedMeals.findIndex(meal => maaltidsType(meal.name) === type)).filter(mi => mi >= 0)
  // Første mellemmåltid efter frokosten (kl. 16-17, efter træning) har samme proteinmål, når det er foreslået.
  const efterTraening = normalizedMeals.findIndex((meal, mi) => erSnack(meal.name) && foreslaaet.has(mi) && dagMaal.every(d => d < mi))
  const dagMaalFor = mi => Math.round(target.kcal * DAGMAALTID_ANDEL[maaltidsType(navn(mi))])
  const loes = (maalMaaltider = []) => {
    const forsoeg = DAGMAAL_TOLERANCE.map(([tol, protein]) => loesEn(maalMaaltider, tol, protein))
    const medMaal = forsoeg.slice(0, -1), uden = forsoeg[forsoeg.length - 1]
    const lille = (mi, g) => erForeslaaetSnack(mi) && rows.reduce((sum, row, i) => sum + (row.mealIndex === mi ? row.macros[0] * g[i] / 100 : 0), 0) < snackMin()
    const hel = g => !normalizedMeals.some((_, mi) => lille(mi, g) && !lille(mi, uden))
    const gamle = medMaal.find(g => alleInde(g) && hel(g)) ?? medMaal.find(g => naesten(g) && hel(g)) ?? (alleInde(uden) ? uden : null) ?? forsoeg.find(faerdig) ?? uden
    if (!aftenValg) return gamle
    // 4431: uden coachens valg af antal vælges klasserne i samme rækkefølge som før, men inden for den første klasse, der
    // har en løsning, går en løsning med mindst AFTEN_ANDEL af dagens kcal efter kl. 16 forud. Har klassen ingen, prøves
    // et samlet mål for måltiderne før kl. 16 (med og uden dagmålene), og den første i samme klasse med AFTEN_ANDEL
    // bruges. Klassen og kulhydrat- og fedtmålet (vægt 1) løsnes ikke.
    const klasser = [[medMaal, g => alleInde(g) && hel(g)], [medMaal, g => naesten(g) && hel(g)], [[uden], alleInde], [forsoeg, faerdig]]
    const [liste, krav] = klasser.find(([l, k]) => l.some(k)) ?? [[uden], () => true]
    const tider = maaltidsTider(normalizedMeals.map(meal => meal.name))
    const erFoer = mi => Boolean(tider[mi] && tider[mi].kl < DAG_SLUT_KL)
    if (!rows.some(row => erFoer(row.mealIndex)) || naarAften(gamle, erFoer)) return gamle
    const medAften = liste.find(g => krav(g) && naarAften(g, erFoer))
    if (medAften) return medAften
    for (const [maal, tol] of FOER16_MAAL) for (const g of [loesEn(maalMaaltider, DAGMAAL_TOLERANCE[0][0], true, erFoer, maal, tol), loesEn(maalMaaltider, null, false, erFoer, maal, tol)]) {
      if (krav(g) && (krav !== faerdig || hel(g)) && naarAften(g, erFoer)) return g
    }
    return gamle
  }
  const naarAften = (g, erFoer) => {
    const kcal = rows.map((row, i) => row.macros[0] * g[i] / 100), alt = kcal.reduce((s, x) => s + x, 0)
    return !(alt > 0) || kcal.reduce((s, x, i) => s + (erFoer(rows[i].mealIndex) ? 0 : x), 0) >= AFTEN_ANDEL * alt
  }
  const loesEn = (maalMaaltider, dagTol, medProtein, erFoer = null, foer16Maal = 0, foer16Tol = 0) => {
    const dag = dagTol === null ? [] : dagMaal.filter(mi => rows.some(row => row.mealIndex === mi))
    const mål = [...maalMaaltider.map(mi => [mi, 0, maaltidMaalFor(mi), maaltidMaalFor(mi) * GENERATOR_POLICY.relativeTolerance]),
      ...(erFoer ? [[erFoer, 0, target.kcal * foer16Maal, target.kcal * foer16Tol]] : []),
      ...dag.filter(mi => !maalMaaltider.includes(mi)).map(mi => [mi, 0, dagMaalFor(mi), dagMaalFor(mi) * dagTol]),
      ...(medProtein && target.protein > 0 ? [...dag, ...(dagTol === null || efterTraening < 0 ? [] : [efterTraening])].map(mi => [mi, 1, target.protein * DAGMAAL_PROTEIN, target.protein * DAGMAAL_PROTEIN * dagTol]) : [])]
    const ekstra = rows.map(row => ({ ...row, macros: [...row.macros, ...mål.map(([mi, k]) => (typeof mi === 'function' ? mi(row.mealIndex) : row.mealIndex === mi) ? row.macros[k] : 0)] }))
    const loesMed = vaegt => solvePortions(ekstra, [...KEYS.map(key => target[key]), ...mål.map(([, , maal]) => maal)],
      [...KEYS.map(key => key === 'carb' || key === 'fat' ? tolerance[key] * vaegt : tolerance[key]), ...mål.map(([, , , tol]) => tol)])
    let solved = loesMed(1)
    // 4348: holdes det valgte antal, og rammer løsningen ikke kcal og protein, løses der igen med halv vægt på kulhydrat og
    // fedt. Den bruges kun, når den kommer nærmere kcal og protein, og fedtet højst er en fjerdedel over målet.
    if (valgt && !faerdig(solved)) {
      const alt = loesMed(2)
      const fedt = rows.reduce((sum, row, i) => sum + row.macros[3] * alt[i] / 100, 0)
      if (kpFejl(alt) < kpFejl(solved) - 1e-9 && fedt <= target.fat * FEDT_OVER_MAX) solved = alt
    }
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
  const lav = g => normalizedMeals.map((meal, mi) => mi).filter(mi => (erHovedmaaltid(navn(mi)) && maaltidKcal(mi, g) < hovedmaaltidMin(target.kcal, navn(mi)))
    || (erForeslaaetSnack(mi) && maaltidKcal(mi, g) < snackMin()))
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
      // 4245: loftets fordeling erstatter de højeste portioner (summen holder sig under gramloftet), og vare- og
      // parringslofterne (hardMax) gælder stadig.
      mine.forEach((row, k) => { row.maxGrams = Math.max(row.minGrams, Math.min(max[k], row.hardMax ?? Infinity)) })
    }
    const vejledt = loes(nye)
    rows.forEach((row, i) => { if (nye.includes(row.mealIndex)) row.minGrams = Math.max(row.minGrams, Math.min(row.maxGrams, Math.floor(vejledt[i] / 5) * 5)) })
    // 4245: de hævede mindsteportioner må tilsammen ikke nå over måltidets gramloft; det, der er for meget, tages fra
    // de varer, der blev hævet mest.
    for (const mi of nye) {
      const mine = rows.map((row, i) => ({ row, foer: foer[i][0] })).filter(({ row }) => row.mealIndex === mi)
      let over = mine.reduce((sum, { row }) => sum + row.minGrams, 0) - gramLoftFor(mi)
      for (const { row, foer: min0 } of mine.sort((a, b) => (b.row.minGrams - b.foer) - (a.row.minGrams - a.foer))) {
        if (over <= 0) break
        const ned = Math.min(row.minGrams - min0, Math.ceil(over / 5) * 5)
        row.minGrams -= ned; over -= ned
      }
    }
    const nyt = loes()
    // 4245: intet måltid må komme over sit gramloft (de hævede portioner kan tilsammen nå over det).
    // Alle måltider tælles, fordi et måltid fra en tidligere runde stadig har sine hævede højeste portioner.
    const gramI = (mi, g) => rows.reduce((sum, row, i) => sum + (row.mealIndex === mi ? g[i] : 0), 0)
    const overLoft = normalizedMeals.some((_, mi) => gramI(mi, nyt) > gramLoftFor(mi) && gramI(mi, nyt) > gramI(mi, grams))
    if (overLoft || fejlSum(rows, nyt, target, tolerance) > fejlSum(rows, grams, target, tolerance) + 1e-9 || nye.some(mi => maaltidKcal(mi, nyt) < maaltidKcal(mi, grams))) {
      rows.forEach((row, i) => { [row.minGrams, row.maxGrams] = foer[i] })
      break
    }
    grams = nyt
  }
  // 4245 (KONTROL: et mellemmåltid med kun en banan på 80 g): et ekstra måltid sidst på dagen under 100 kcal tages
  // væk, når dagen stadig rammer alle fire mål uden det.
  for (;;) {
    const mi = normalizedMeals.length - 1, sidste = normalizedMeals[mi]
    if (!sidste?.id.startsWith('ekstra-') || maaltidKcal(mi, grams) >= 100) break
    const behold = rows.map((row, i) => row.mealIndex !== mi ? i : -1).filter(i => i >= 0)
    const foerRows = rows.slice()
    rows.splice(0, rows.length, ...behold.map(i => foerRows[i]))
    const nyt = loes()
    if (fejlSum(rows, nyt, target, tolerance) > fejlSum(foerRows, grams, target, tolerance) + 1e-9) { rows.splice(0, rows.length, ...foerRows); break }
    normalizedMeals.pop(); grams = nyt
  }
  // 4350: frugt i et måltid med hovedret fylder højst 60 % af måltidets gram. Bryder løsningen det, holdes måltidets andre
  // varer på mindst deres gram, frugten får højst 1,5 gange resten, og dagen løses igen, så andre måltider tager energien.
  // Kan frugten ikke komme så langt ned (dens egen mindste portion), hæves måltidets fyldige base i stedet inden for sit
  // spænd. Grænserne bliver stående, så mælketrinnet nedenfor ikke bryder dem igen.
  for (let runde = 0; runde < 3; runde++) {
    let brudt = false
    for (const mi of normalizedMeals.keys()) {
      const mine = rows.map((row, i) => ({ row, i })).filter(({ row }) => row.mealIndex === mi)
      const brud = frugtAndel(mine.map(({ row, i }) => ({ name: row.food.name, grams: grams[i] })))
      if (!brud) continue
      brudt = true
      const frugt = mine[brud.frugt].row
      for (const { row, i } of mine) if (row !== frugt) row.minGrams = Math.max(row.minGrams, Math.min(row.maxGrams, grams[i]))
      frugt.maxGrams = Math.max(frugt.minGrams, Math.min(frugt.maxGrams, brud.hoej))
      let mangler = Math.ceil(frugt.maxGrams * (1 - FRUGT_ANDEL_MAX) / FRUGT_ANDEL_MAX / 5 - 1e-9) * 5 - brud.rest
      for (const { row } of mine.filter(({ row }) => row !== frugt && basisSlags(row.food.name))
        .sort((a, b) => (b.row.maxGrams - b.row.minGrams) - (a.row.maxGrams - a.row.minGrams))) {
        if (mangler <= 0) break
        const op = Math.min(mangler, row.maxGrams - row.minGrams)
        row.minGrams += op; mangler -= op
      }
    }
    if (!brudt) break
    grams = loes()
  }
  // 4245: mælk til grød står 2 til 3 gange grynene i den færdige plan. Bryder løsningen forholdet, låses grynene på
  // deres gram, mælken får forholdets spænd (inden for sine egne grænser), og dagen løses igen.
  for (const mi of normalizedMeals.keys()) {
    const mine = rows.map((row, i) => ({ row, i })).filter(({ row }) => row.mealIndex === mi)
    const brud = maelkForhold(mine.map(({ row, i }) => ({ name: row.food.name, grams: grams[i] })))
    if (!brud) continue
    const gryn = mine.find(({ row }) => row.food.name === 'Havregryn'), maelk = mine[brud.maelk].row
    // Mindsteportionen fra hovedmåltidets mål ovenfor er en hjælp til løseren, ikke en grænse; varens egen gælder.
    const lav = Math.max(maelk.startMin, Math.min(maelk.maxGrams, brud.lav)), hoej = Math.min(maelk.maxGrams, Math.max(maelk.startMin, brud.hoej))
    gryn.row.minGrams = gryn.row.maxGrams = grams[gryn.i]
    maelk.minGrams = lav; maelk.maxGrams = hoej
    grams = loes()
  }
  // 4308: på vejen 'slut' sættes en foreslået bælgfrugt over 250 g til 250 g, og dagen løses igen, så de andre varer tager
  // resten (genererUdenBaelg). Coachens egne varer røres ikke.
  const baelg = baelgLoft !== 'slut' ? [] : rows.map((row, i) => i).filter(i => foreslaaet.has(rows[i].mealIndex) && BAELG.test(rows[i].food.name) && grams[i] > BAELG_MAX_GRAM)
  if (baelg.length) {
    for (const i of baelg) {
      // De frigjorte gram må gå til måltidets andre varer inden for deres egen portion (ikke nødder, olie, mejeri med eget
      // loft eller varer i parringen), mest kulhydrat først (bælgfrugten var stivelsen), så måltidet ikke vokser i gram.
      let fri = grams[i] - BAELG_MAX_GRAM
      for (const row of rows.filter(row => row.mealIndex === rows[i].mealIndex && row !== rows[i] && !BAELG.test(row.food.name)
        && !NOEDDER.test(row.food.name) && !PARRET.test(row.food.name) && !maksGramIMaaltid(row.food.name, navn(row.mealIndex))).sort((a, b) => b.macros[2] - a.macros[2])) {
        const op = Math.min(fri, Math.max(0, graenserFor(row.food).maxGrams - row.maxGrams))
        row.maxGrams += op; fri -= op
      }
      rows[i].maxGrams = BAELG_MAX_GRAM; rows[i].minGrams = Math.min(rows[i].minGrams, BAELG_MAX_GRAM)
    }
    grams = loes()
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
  const resultat = { policyVersion: GENERATOR_POLICY.version, status, targets: target, tolerance, meals: resultMeals,
    totals, displayTotals: calculated.totals, deviation, bounds,
    message: met ? 'Planen rammer alle fire mål inden for den viste tolerance. Gennemgå portionerne.'
      : status === 'infeasible' ? 'Målet kan ikke nås inden for tolerancen med de valgte fødevarer og portionsgrænser. Se afvigelserne; vælg andre fødevarer eller grænser.'
        : 'Der blev ikke fundet en plan inden for tolerancen. Se afvigelserne; prøv andre fødevarer eller portionsgrænser. Søgningen beviser ikke, at målet er umuligt.' }
  // 4245: trinnet med et ekstra måltid prøves kun, når parringen har skåret varer ned (skjult felt, ikke en del af planen).
  if (!met && rows.some(row => row.parBegraenset)) Object.defineProperty(resultat, 'parBegraenset', { value: true })
  return resultat
}
