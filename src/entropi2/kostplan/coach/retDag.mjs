// 4198: "Ret denne dag" retter dagen, hvor den står i ugen fra Claude: kun dagens måltider og gram,
// Gem og Fortryd. Gem aktiverer den rettede dag for atleten (samme skrivning som den gamle editor).
import { FOODS } from '../foedevarer/index.mjs'
import { createPlanAdapter } from '../planAdapter.mjs'
import { catalogFoods, number, totals } from './model.mjs'
import { vareLofter } from '../portioner.mjs'

const katalog = new Map(catalogFoods(FOODS).map(food => [food.id, food]))

// Dagens gemte fødevare (fra versionen) eller, uden den, katalogets. null, hvis ingen af dem kan bruges.
const madvare = (dag, mi, pi, foodId) => {
  const gemt = dag.foods?.[mi]?.[pi]
  return (gemt && gemt.id === foodId ? catalogFoods([gemt])?.[0] : null) ?? katalog.get(foodId) ?? null
}

// Dagens måltider som rækker med gram som tekst. null, hvis en fødevare ikke kan regnes på.
export function retDagRaekker(dag) {
  if (!Array.isArray(dag?.meals) || !dag.meals.length) return null
  const raekker = dag.meals.map((meal, mi) => ({ name: meal.name,
    portions: meal.portions.map((p, pi) => ({ foodId: p.foodId, name: p.name, grams: String(p.grams), food: madvare(dag, mi, pi, p.foodId) })) }))
  return raekker.every(meal => meal.portions.length && meal.portions.every(p => p.food)) ? raekker : null
}

// Rækkerne som plan til planAdapter.activate. 0 g fjerner fødevaren; et måltid uden fødevarer udgår.
// 4261: ingen vare gemmes over sit vareloft (portioner.mjs), heller ikke når feltet er sprunget over.
export function retDagPlan({ athleteId, dag, raekker }) {
  const meals = raekker.map((meal, mi) => {
    const portions = meal.portions.filter(p => number(p.grams, 10000) !== 0), lofter = vareLofter(meal.name, portions.map(p => p.name))
    return { id: `meal-${mi}`, name: meal.name, items: portions.map((p, i) => {
      const grams = number(p.grams, 10000)
      return { grams: grams !== null && lofter[i] ? Math.min(grams, lofter[i]) : grams, food: p.food }
    }) }
  })
    .filter(meal => meal.items.length)
  if (!meals.length || meals.some(meal => meal.items.some(item => item.grams === null || !item.food))) return null
  const intensity = typeof dag.intensity === 'number' ? Math.round(dag.intensity * 10000) / 100 : 0
  return { athleteId, date: dag.date, goal: dag.goal ?? 'vedligehold', intensity, portionGuidance: dag.portionGuidance ?? null, meals }
}

// kcal og protein for rækkerne, som de står nu; null ved ugyldige gram.
export function retDagTotal(raekker) {
  const plan = retDagPlan({ athleteId: 'x', dag: { date: '2000-01-01' }, raekker })
  return plan ? totals(plan.meals) : null
}

export async function gemRetDag({ client, athlete, dag, raekker }) {
  const plan = retDagPlan({ athleteId: athlete.id, dag, raekker })
  if (!plan || !totals(plan.meals)) throw Error('Skriv gram som tal over 0, eller 0 for at fjerne en fødevare.')
  const adapter = createPlanAdapter({ enabled: true, client, athleteId: athlete.id, date: dag.date })
  const receipt = await adapter.activate(plan)
  if (!receipt?.ok) throw Error('Dagen kunne ikke gemmes. Prøv igen.')
  return receipt
}
