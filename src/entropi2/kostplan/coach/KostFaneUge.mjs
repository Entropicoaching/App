import * as React from 'react'
import { readClaudeWeek, plusDage } from './claudeWeekModel.mjs'
import { statusText, seenText, missedText } from './ClaudeWeek.mjs'
import UgeOpskrifter from './UgeOpskrifter.mjs'
import KostCoachValg4436 from './KostCoachValg4436.mjs'
import KostCoachDag4445 from './KostCoachDag4445.mjs'

// 3962: profilens Kost-fane samler ugens plan og kostlog under målene. Alt er genbrug: ugens status og "Set" fra
// ClaudeWeek (kun tekstlinjerne, ingen send- eller ret-knapper), og Kostlog mod planen og opskrifter fra UgeOpskrifter.
// Kun kostplan_v1_* og meal_logs læses; læsning af "Set" tåler, at kostplan_v1_seen mangler (readClaudeWeek giver så seen null).
// 4436: KostCoachValg4436 læser desuden atletens valg og ønsker (kost_valg_v1_*, kost_oensker_v1); uden dem vises intet.
// 4445: KostCoachDag4445 viser pr. dag i den sendte uge, hvad atleten tilpassede (kost_dag_afvigelser_v1); uden dem intet.
const h = React.createElement
const MEAL_COLUMNS = 'id, athlete_id, date, meal, kcal, protein, carb, fat'
const maerke = { display: 'inline-block', padding: '4px 10px', borderRadius: 999, border: '1px solid currentColor', fontSize: 14 }

export const ingenUge = 'Ingen kostuge sendt endnu'

// De seneste 7 dages måltidslog for netop denne atlet. Fejl giver undefined: loggen udebliver, planen står som før.
export async function readKostFaneLog({ client, athlete, today }) {
  const result = await client.from('meal_logs').select(MEAL_COLUMNS).eq('athlete_id', athlete.id)
    .gte('date', plusDage(today, -6)).lte('date', today).order('date', { ascending: true }).limit(500)
  if (!result || result.error || !Array.isArray(result.data) || result.data.length > 500) return undefined
  return result.data.filter(row => row?.athlete_id === athlete.id)
}

export function kostFaneUgeView(week) {
  if (!week || week.state !== 'ready') return h('p', { 'data-kostfane-ingen-uge': true, style: { margin: '8px 0' } }, ingenUge)
  const set = seenText(week), missed = missedText(week)
  return h('div', { 'data-kostfane-uge': week.status, style: { textAlign: 'left', marginBottom: 8 } },
    h('h3', { style: { marginBottom: 8 } }, 'Ugens kostplan'),
    missed && h('p', { style: { margin: '0 0 8px' } }, missed),
    h('p', { style: { margin: '0 0 8px' } }, h('span', { role: 'status', 'data-status': week.status, style: maerke }, statusText(week))),
    set && h('p', { style: { margin: '0 0 8px' } }, h('span', { role: 'status', 'data-seen': week.seen, style: maerke }, set)))
}

export default function KostFaneUge({ client, athlete, today }) {
  const [state, setState] = React.useState({ athleteId: null, week: null, logs: undefined, done: false })
  React.useEffect(() => {
    if (typeof client?.from !== 'function' || !athlete?.id || !today) return undefined
    let current = true
    ;(async () => {
      const week = await readClaudeWeek({ client, athlete, today })
      const logs = week.state === 'ready' ? await readKostFaneLog({ client, athlete, today }).catch(() => undefined) : undefined
      return { athleteId: athlete.id, week, logs, done: true }
    })().then(value => { if (current) setState(value) },
      () => { if (current) setState({ athleteId: athlete.id, week: null, logs: undefined, done: true }) })
    return () => { current = false }
  }, [client, athlete?.id, athlete?.kcal_target, athlete?.protein_target, today])
  if (typeof client?.from !== 'function') return null
  if (!state.done || state.athleteId !== athlete?.id) return h('p', { role: 'status', 'data-kostfane-uge': 'loading' }, 'Henter ugen…')
  return h('section', { 'data-kostfane-samlet': true },
    kostFaneUgeView(state.week),
    h(KostCoachValg4436, { client, athlete, today }),
    state.week?.state === 'ready' && h(KostCoachDag4445, { client, athlete, fra: state.week.start }),
    state.week?.state === 'ready' && h(UgeOpskrifter, { client, athlete, today, mealLogs: state.logs }))
}
