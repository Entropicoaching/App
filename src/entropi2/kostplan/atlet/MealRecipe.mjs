import { createElement as h } from 'react'
import * as opskrifter from '../husstand/opskrifter.mjs'

// 3940 tilføjer KOSTUGE_OPSKRIFTER og ALLE_OPSKRIFTER; findes de ikke endnu, bruges husstandsopskrifterne.
const ALLE = opskrifter.ALLE_OPSKRIFTER ?? opskrifter.HUSSTAND_OPSKRIFTER

// 3941: "Se opskrift" under et planmåltid med opskriftId. Gram er planens (den skalerede portion),
// aldrig opskriftens grundportion. Ukendt id viser ingenting, så måltidet står som før.
const control = { minHeight: 44, paddingBlock: 12, cursor: 'pointer', font: 'inherit', boxSizing: 'border-box' }
const number = value => value.toLocaleString('da-DK', { maximumFractionDigits: 1 })

// 4101: ugeoverblikket viser rettens navn fra samme opskrift.
export const opskriftFor = meal => (meal?.opskriftId && ALLE.find(item => item.id === meal.opskriftId)) || null

export default function MealRecipe({ meal, onSpistOpskrift, disabled, open = false }) {
  const recipe = opskriftFor(meal)
  if (!recipe) return null
  return h('details', { 'data-opskrift': recipe.id, ...(open ? { open: true } : {}), style: { minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' } },
    h('summary', { style: control, 'aria-label': `${meal.name}: Se opskrift` }, 'Se opskrift'),
    // 3992: kun når gramene er rettet, logger opskriften noget andet end "Spist som planlagt"; ellers er der kun én knap.
    meal.adjusted && typeof onSpistOpskrift === 'function' && h('button', { type: 'button', style: control, disabled,
      'data-spist-opskrift': recipe.id, 'aria-label': `${meal.name}: spist som opskriften`, onClick: onSpistOpskrift },
      `Spist som opskriften (${number(meal.planGrams)} g)`),
    h('h3', null, recipe.name),
    // 4001: "1 minut", ikke "1 minutter".
    h('p', null, `${recipe.minutter} ${recipe.minutter === 1 ? 'minut' : 'minutter'} · 1 portion (din egen)`),
    h('h4', null, 'Ingredienser i din portion'),
    h('ul', { style: { paddingInlineStart: '1.25rem' } },
      ...meal.foods.map(food => h('li', { key: food.id }, `${food.name} · ${number(food.grams)} g`))),
    recipe.krydderier.length > 0 && h('p', null, `Krydderier: ${recipe.krydderier.join(', ')}`),
    h('h4', null, 'Fremgangsmåde'),
    h('ol', { style: { paddingInlineStart: '1.25rem' } }, ...recipe.steps.map((step, index) => h('li', { key: index }, step))))
}
