import { FOODS } from './foedevarer/index.mjs'
import { portion } from './husstand/plan.mjs'
import { portionSpaend, retForhold } from './portioner.mjs'
import { tjekMaaltid } from './realisme.mjs'

// Ordre 4385 (4382: "regnemodellen kan ikke ramme 990 kcal inden for 5 %"): ved lave mål (1.400 til 1.800 kcal)
// står rettens kulhydratvare på sit minimum, og resten af retten må højst skaleres 20 % op, så proteinet låses for
// lavt (op til 19 % under). Er proteinet låst, får rettens magreste proteinvare (fx kyllingebryst, skyr, tun) lov at
// vokse inden for sit normale portionsspænd, mens resten af retten skrumper (højst til 60 % af en ren skalering,
// som i portion()), så energien holdes. Kun opskriftUge (Generér næste uge og Første uge) bruger det; husstandens
// plan og coachens Generér er uændrede.
const byId = new Map(FOODS.map(food => [food.id, food]))
const per = (food, key) => (food.nutrientsPer100g[key] ?? 0) / 100
const rund = grams => grams < 20 ? Math.max(1, Math.round(grams)) : Math.round(grams / 5) * 5
const graenser = food => { const s = portionSpaend(food.name); return s ? { minGram: s.min, maxGram: s.max } : { minGram: 1, maxGram: Infinity } }
const clamp = (value, { minGram, maxGram }) => Math.min(maxGram, Math.max(minGram, value))
const MAGER = 0.6

// Rettens magreste proteinvare: mindst 40 % af energien fra protein og mindst 8 g pr. 100 g, ikke flex eller fedtvare.
export function proteinVare(recipe) {
  let bedst = null, bedstAndel = 0
  for (const item of recipe.ingredients) {
    if (item.foodId === recipe.flex || item.foodId === recipe.fedtflex) continue
    const food = byId.get(item.foodId), kcal = per(food, 'energyKcal'), protein = per(food, 'proteinG')
    const andel = kcal > 0 ? 4 * protein / kcal : 0
    if (protein >= 0.08 && andel >= 0.35 && andel > bedstAndel) { bedst = item.foodId; bedstAndel = andel }
  }
  return bedst
}

export function portionMedProtein(recipe, maal) {
  const foer = portion(recipe, maal)
  if (foer.proteinLaast !== 'op') return foer
  const pid = proteinVare(recipe)
  if (!pid) return foer
  const fedtFaktor = maal.fedtFaktor ?? 1
  const base = recipe.ingredients.map(item => item.foodId === recipe.fedtflex ? { ...item, grams: item.grams * fedtFaktor } : item)
  const pFood = byId.get(pid), flexFood = byId.get(recipe.flex)
  const x = foer.items.find(item => item.foodId === recipe.flex)?.grams ?? 0
  const y0 = foer.items.find(item => item.foodId === pid).grams
  const rest = base.filter(item => item.foodId !== recipe.flex && item.foodId !== pid)
  const sum = key => rest.reduce((total, item) => total + per(byId.get(item.foodId), key) * item.grams, 0)
  const Pr = sum('proteinG'), Er = sum('energyKcal'), pp = per(pFood, 'proteinG'), ep = per(pFood, 'energyKcal')
  const aProp = maal.kcal / base.reduce((total, item) => total + per(byId.get(item.foodId), 'energyKcal') * item.grams, 0)
  const aMin = 0.6 * aProp
  const Pt = maal.protein - x * per(flexFood, 'proteinG'), Et = maal.kcal - x * per(flexFood, 'energyKcal')
  // Løs a * Pr + y * pp = Pt og a * Er + y * ep = Et.
  const det = Pr * ep - Er * pp
  let a = det ? (Pt * ep - Et * pp) / det : aMin
  if (a > 1.2 * aProp) a = 1.2 * aProp
  // Kan resten ikke skrumpe mere, vokser proteinvaren kun, så længe energien er der (det manglende protein flytter
  // bygDag til de andre måltider), medmindre maal.magerVinder er sat, og den er meget mager (kylling, kalkun, tun):
  // så vinder proteinet. bygDag prøver begge og beholder dagen tættest på målet.
  const loft = !(a >= aMin)
  if (loft) a = aMin
  const yGraense = { minGram: y0, maxGram: graenser(pFood).maxGram }
  const yRaa = loft && !(maal.magerVinder && 4 * pp / ep >= MAGER) ? Math.min((Pt - a * Pr) / pp, (Et - a * Er) / ep) : (Pt - a * Pr) / pp
  const y = clamp(yRaa, yGraense)
  const fedtMax = recipe.fedtflex ? Math.min(graenser(byId.get(recipe.fedtflex)).maxGram, 4 * recipe.ingredients.find(item => item.foodId === recipe.fedtflex).grams) : Infinity
  const items = retForhold(base.map(item => {
    const food = byId.get(item.foodId)
    const raw = item.foodId === recipe.flex ? x : item.foodId === pid ? y : item.grams * a
    const limit = item.foodId === recipe.fedtflex ? { minGram: graenser(food).minGram, maxGram: fedtMax } : graenser(food)
    return { foodId: item.foodId, name: food.name, grams: rund(clamp(raw, limit)), ...(item.vare ? { vare: item.vare } : {}) }
  }))
  const check = tjekMaaltid({ items: items.map(({ foodId, grams }) => ({ foodId, grams })) })
  if (check.problemer.length || !(check.beregnet.protein > foer.totals.protein)) return foer
  return { ...foer, items, totals: check.beregnet, problemer: check.problemer,
    maettet: loft ? 'ned' : foer.maettet === 'op' ? 'op' : null, proteinLaast: y < yRaa || loft && y < (Pt - a * Pr) / pp ? 'op' : null }
}
