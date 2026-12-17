import * as React from 'react'
import { heleKcal } from '../kcalVisning.mjs'

// 4238 (Marc 15. dec.: "kode det gamle væk så det hele styres fra et sted"): Ret gram før spist og kontrollen af
// blokerede måltider bor nu i Ugens måltid (MaaltidDybde) for dagens planmåltider. Samme regler som den gamle
// dagsliste Dagens kostplan: dagsmodellens controller (markEaten, toggleEdit, setGrams, confirmNotLogged) og snapshot.
const h = React.createElement
const control = { minHeight: 44, minWidth: 44, maxWidth: '100%', whiteSpace: 'normal', font: 'inherit',
  background: '#1c1c18', color: '#edeae2', border: '1px solid #414139', borderRadius: 8, padding: '8px 14px' }
const number = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }).format(value)
const macros = values => values ? `${heleKcal(values.kcal)} kcal · ${number(values.protein)} g protein · ${number(values.carb)} g kulhydrat · ${number(values.fat)} g fedt`
  : 'Næringsdata mangler eller gram er ugyldige.'
const button = (text, onClick, disabled = false, props = {}) => h('button', { type: 'button', style: disabled ? { ...control, opacity: 0.6 } : control, onClick, disabled, ...props }, text)

// Dagens måltid fra dagsmodellen, når Ugens måltid er dagens og planen er hentet; ellers intet (andre dage er kun læsning).
export function dagensMaaltid(styring, mealId) {
  const s = styring?.snapshot
  if (!s || s.mode !== 'plan' || !Array.isArray(s.meals)) return null
  return s.meals.find(meal => meal.id === mealId) ?? null
}

export const blokeredeIds = styring => new Set(styring?.snapshot?.mode === 'plan' && Array.isArray(styring.snapshot.meals)
  ? styring.snapshot.meals.filter(meal => meal.blocked).map(meal => meal.id) : [])

export default function MaaltidHandling({ styring, mealId }) {
  const s = styring?.snapshot, c = styring?.controller
  const meal = dagensMaaltid(styring, mealId)
  if (!meal || !c) return null
  return h('section', { 'aria-label': `Registrér ${meal.name}`, 'data-maaltid-handling': meal.id, 'aria-busy': s.pending, style: { marginTop: 16 } },
    s.message && h('p', { role: ['save-error', 'uncertain'].includes(s.phase) ? 'alert' : 'status', 'aria-live': 'polite' }, s.message),
    s.phase === 'uncertain' && button('Hent dagen igen', c.load),
    !s.canSave && h('p', { role: 'alert' }, 'Registrering af planmåltider er ikke tilsluttet.'),
    meal.eaten ? h('p', { role: 'status' }, 'Spist') : h('div', null,
      meal.blocked && h('div', { 'data-maaltid-blokeret': '' },
        h('p', { role: 'alert' }, 'Registreringen er uafklaret eller ændret i kostloggen. Kontrollér måltidet under Kostlog, vægt og vand før du prøver igen.'),
        s.canRelease && button('Måltidet står ikke i kostloggen – lås op', () => c.confirmNotLogged?.(meal.id), s.pending,
          { 'aria-label': `${meal.name}: Måltidet står ikke i kostloggen – lås op` })),
      // 4362 (Marc 15. dec.: "når den samme ting opstår 2 gnge"): måltidets tal står i Ugens måltid lige over;
      // linjen med tallene for de valgte gram står kun under Ret gram, hvor den ændrer sig med grammene.
      button(s.pending ? 'Gemmer…' : meal.adjusted ? 'Spist med rettede gram' : 'Spist som planlagt', () => c.markEaten?.(meal.id), !meal.canSave,
        { 'aria-label': `${meal.name}: ${meal.adjusted ? 'Spist med rettede gram' : 'Spist som planlagt'}` }),
      h('details', { open: meal.editing, style: { marginTop: 8 },
        onToggle: event => { if (event.currentTarget.open !== meal.editing) c.toggleEdit?.(meal.id) } },
      h('summary', { style: { ...control, paddingBlock: 12, cursor: 'pointer' } }, `Ret gram: ${meal.name}`),
      ...meal.foods.map(food => h('label', { key: food.id, style: { display: 'block', marginBlock: 12 } },
        `${food.name} (g)`,
        h('input', { type: 'text', inputMode: 'decimal', value: food.grams,
          disabled: s.pending || s.phase === 'uncertain' || meal.blocked,
          'aria-label': `${meal.name}: ${food.name} (g)`, style: { ...control, width: '100%', boxSizing: 'border-box' },
          onChange: event => c.setGrams?.(meal.id, food.id, event.currentTarget.value) }))),
      h('p', null, macros(meal.values)),
      !meal.values && h('p', { role: 'alert' }, 'Angiv gyldige gram og kendte næringsdata før du markerer måltidet som spist.'))))
}
