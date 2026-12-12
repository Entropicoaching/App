import * as React from 'react'
import { isDayReceipt } from '../../../mealEvidence.mjs'
import { navnNoegle, erFriRaekke } from '../friPulje.mjs'

// 3957: coachen ser pr. dag og måltid planen (navn, kcal) mod det atleten loggede i meal_logs.
// Kilden er coachens egen læsning af meal_logs (nutritionRead.mealLogs, de seneste 7 dage); intet nyt læses eller skrives.
// En logrække hører til et planmåltid, når navnet er det samme (som atletens egen regel i aabneLoggedeIds).
const h = React.createElement
const TOLERANCE = 0.1
const kcalTal = value => Number(String(value).replace(',', '.'))
const afrund = value => Math.round(value).toLocaleString('da-DK')

export function kostlogModel({ days, mealLogs, today }) {
  if (!Array.isArray(days) || !Array.isArray(mealLogs) || !days.length) return null
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10)
  const rows = mealLogs.filter(row => typeof row?.meal === 'string' && row.meal.trim() && !isDayReceipt(row))
  const vist = days.filter(d => d.meals.length && d.date >= from && d.date <= today).map(d => {
    const brugt = new Set()
    const dagRows = rows.filter(row => row.date === d.date)
    const meals = d.meals.map(meal => {
      const nøgle = navnNoegle(meal.name), opskrift = meal.recipeName ? navnNoegle(meal.recipeName) : null
      const plan = { navn: meal.name, kcal: meal.kcal ?? null }
      const row = dagRows.find(r => !brugt.has(r) && !erFriRaekke(r) && navnNoegle(r.meal) === nøgle)
        ?? (opskrift ? dagRows.find(r => !brugt.has(r) && !erFriRaekke(r) && navnNoegle(r.meal) === opskrift) : null)
      if (!row) return { ...plan, status: 'ikke-logget' }
      brugt.add(row)
      const kcal = kcalTal(row.kcal)
      const afviger = plan.kcal > 0 && Number.isFinite(kcal) && Math.abs(kcal - plan.kcal) > plan.kcal * TOLERANCE
      const somOpskrift = opskrift && navnNoegle(row.meal) === opskrift
      return { ...plan, logKcal: Number.isFinite(kcal) ? kcal : null, status: afviger ? 'andet' : somOpskrift ? 'opskrift' : 'planlagt' }
    })
    const andre = dagRows.filter(r => !brugt.has(r)).map(r => ({ navn: r.meal.trim(), kcal: Number.isFinite(kcalTal(r.kcal)) ? kcalTal(r.kcal) : null }))
    return { date: d.date, label: d.label, meals, andre }
  })
  return vist.length ? { days: vist } : null
}

const TEKST = { planlagt: 'Som planlagt', opskrift: 'Spist som opskriften', andet: 'Andet', 'ikke-logget': 'Ikke logget' }

export function kostlogView(model) {
  if (!model) return null
  return h('section', { 'data-kostlog-mod-plan': true, style: { textAlign: 'left', overflowWrap: 'anywhere', marginTop: 12 } },
    h('h3', { style: { marginBottom: 8 } }, 'Kostlog mod planen'),
    h('ul', { style: { listStyle: 'none', padding: 0, margin: 0 } }, ...model.days.map(d =>
      h('li', { key: d.date, 'data-kostlog-dag': d.date, style: { borderTop: '1px solid rgba(127,127,127,.3)', padding: '8px 0' } },
        h('strong', null, d.label),
        ...d.meals.map((m, i) => h('p', { key: i, 'data-status': m.status, style: { margin: '4px 0 0' } },
          `${m.navn}${m.kcal ? ` (plan ${afrund(m.kcal)} kcal)` : ''}: ${TEKST[m.status]}`
          + (m.status === 'andet' && m.logKcal !== null ? `, loggede ${afrund(m.logKcal)} kcal` : ''))),
        d.andre.length > 0 && h('p', { 'data-andet': true, style: { margin: '4px 0 0' } },
          `Andet logget: ${d.andre.map(a => `${a.navn}${a.kcal !== null ? ` ${afrund(a.kcal)} kcal` : ''}`).join(', ')}`)))))
}
