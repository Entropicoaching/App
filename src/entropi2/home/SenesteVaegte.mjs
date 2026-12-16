import { createElement as h } from 'react'
import { homeStyles as s } from './homeStyles.mjs'
import { ugeVaegt, ugeVaegtLinje } from '../nutrition/ugeVaegt.mjs'

// Ordre 4199: et lille vægtkort på Hjem med atletens seneste vejninger, nyeste først. Også vejningen fra ugens
// check-in står her med det samme (HomeSession lægger den i weightLogs via det varige signal). Uden vejninger: intet.
const MONTHS = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
const kg = value => (Math.round(value * 10) / 10).toFixed(1).replace('.', ',')
const dag = (day, today) => {
  if (day === today) return 'i dag'
  const [, m, d] = day.split('-').map(Number)
  return `${d}. ${MONTHS[m - 1]}`
}

// Én vejning pr. dag (senest leverede række vinder), nyeste først.
function dagVaegte(weightLogs, athleteId, today) {
  if (!Array.isArray(weightLogs) || typeof athleteId !== 'string' || !athleteId) return []
  const pr = new Map()
  for (const row of weightLogs) {
    if (row?.athlete_id != null && row.athlete_id !== athleteId) continue
    const day = String(row?.logged_at ?? '').slice(0, 10)
    const value = Number(String(row?.weight ?? '').replace(',', '.'))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || (today && day > today) || !(value > 0)) continue
    pr.set(day, value)
  }
  return [...pr.entries()].sort((a, b) => a[0] < b[0] ? 1 : -1).map(([date, weight]) => ({ date, weight }))
}

export function senesteVaegte(weightLogs, athleteId, today, antal = 3) {
  return dagVaegte(weightLogs, athleteId, today).slice(0, antal)
    .map(({ date, weight }) => ({ day: date, text: `${kg(weight)} kg`, when: dag(date, today) }))
}

// Ordre 4279: ugens snit og ændring mod ugen før med samme beregning og ord som Kost i dag og coachens KostMaal.
export function hjemUgeVaegt(weightLogs, athleteId, today) {
  return ugeVaegtLinje(ugeVaegt(dagVaegte(weightLogs, athleteId, today), today))
}

export default function SenesteVaegte({ weightLogs, athleteId, today }) {
  const rows = senesteVaegte(weightLogs, athleteId, today)
  if (!rows.length) return null
  const uge = hjemUgeVaegt(weightLogs, athleteId, today)
  return h('section', { style: { ...s.card, padding: '12px 16px' }, 'aria-label': 'Seneste vægte', 'data-hjem-seneste-vaegte': '' },
    h('p', { style: { ...s.eyebrow, margin: 0 } }, 'Seneste vægte'),
    h('p', { style: { ...s.text, margin: '4px 0 0', color: '#edeae2' } },
      rows.map(row => `${row.text} ${row.when}`).join(' · ')),
    uge && h('p', { style: { ...s.text, margin: '4px 0 0' }, 'data-hjem-uge-vaegt': '' }, uge))
}
