// Ordre 4408 (Marc 18. dec.: "Atletens fremgangsrapport", månedlig rapport med e1RM og top sets, vægt, logget pas og
// måltider, med en kort kommentar fra coachen). Hentning til maanedsRapport (4407), afsendelse som øjebliksbillede i
// fremgangsrapport_v1 (migration 20261218170000_fremgangsrapport_4408.sql) og atletens læsning af sendte rapporter.
// Ingen push. Fejl giver null eller { error }; intet gættes.
import { fremgangLogsQuery } from '../../fremgangLogs.js'
import { addCalendarDays, calendarDay } from '../../calendarDate.js'
import { weightTrend } from '../tracking/weightTrend.mjs'
import { maanedsRapport, rapportPeriode, FASER } from './maanedsRapport.mjs'
import { createPlanAdapter } from '../kostplan/planAdapter.mjs'
import { RAPPORT_TABEL, KOLONNER } from './rapportLaes.mjs'

export { RAPPORT_TABEL, laesSendteRapporter, rapportSet, markerRapportSet, hjemLinjeTekst } from './rapportLaes.mjs'

export const KOMMENTAR_MAX = 500

// Rapporten for sidste hele måned ('ÅÅÅÅ-MM'), set fra i dag.
export function forrigeMaaned(today) {
  const dag = calendarDay(today)
  if (!dag) return null
  const [y, m] = dag.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

const sorterUge = w => ({ ...w, sessions: (w.sessions || [])
  .sort((a, b) => (a.session_order ?? 0) - (b.session_order ?? 0))
  .map(s => ({ ...s, exercises: (s.exercises || []).sort((a, b) => (a.exercise_order ?? 0) - (b.exercise_order ?? 0)) })) })

// Ordre 4413: fasen er goal i kostplanens aktive godkendte version (samme læsevej som Kost: loadActive og
// VaegtMaals goal-forespørgsel), slået op ved slutningen af periodens første uge og ved periodens slut.
// Skiftede fasen, mangler planen eller tabellerne, eller fejler noget, er der ingen fase.
async function goalPaaDag(client, athleteId, date) {
  const active = await createPlanAdapter({ enabled: true, client, athleteId, date }).loadActive()
  if (!active?.revision) return null
  const response = await client.from('kostplan_v1_versions').select('goal').eq('id', active.revision).eq('plan_id', active.id).limit(2)
  return !response?.error && Array.isArray(response?.data) && response.data.length === 1 ? response.data[0].goal ?? null : null
}

export async function hentFase({ client, athleteId, maaned, today } = {}) {
  const idag = calendarDay(today)
  const periode = idag && rapportPeriode(maaned, idag)
  if (!periode || typeof client?.from !== 'function' || typeof athleteId !== 'string' || !athleteId) return null
  try {
    const start = await goalPaaDag(client, athleteId, addCalendarDays(periode.fra, 6))
    const slut = start && await goalPaaDag(client, athleteId, periode.til)
    return start === slut && FASER.includes(slut) ? slut : null
  } catch { return null }
}

// Alt det, maanedsRapport skal bruge for perioden og perioden før. null ved enhver fejl.
export async function hentRapportGrundlag({ client, athleteId, maaned, today } = {}) {
  const idag = calendarDay(today)
  const periode = idag && rapportPeriode(maaned, idag)
  if (!client || typeof client.from !== 'function' || typeof athleteId !== 'string' || !athleteId || !periode) return null
  const fra = periode.forrige.fra
  try {
    const [logs, weeks, vaegt, kost, fase] = await Promise.all([
      fremgangLogsQuery(client, athleteId),
      client.from('weeks').select('*, sessions(*, exercises(*))').eq('athlete_id', athleteId)
        .gte('start_date', addCalendarDays(fra, -6)).lte('start_date', periode.til).order('start_date'),
      client.from('weight_logs').select('athlete_id, weight, logged_at, created_at').eq('athlete_id', athleteId)
        .gte('logged_at', fra).lte('logged_at', periode.til).order('logged_at'),
      client.from('meal_logs').select('date, meal').eq('athlete_id', athleteId).gte('date', fra).lte('date', periode.til),
      hentFase({ client, athleteId, maaned, today: idag }),
    ])
    if ([logs, weeks, vaegt, kost].some(r => r?.error || !Array.isArray(r?.data))) return null
    return { logs: logs.data, weeks: weeks.data.map(sorterUge),
      vejninger: weightTrend(vaegt.data, athleteId, periode.til).daily.map(d => ({ date: d.date, weight: d.weight })),
      kost: kost.data, kostBruges: kost.data.length > 0, fase, maaned, today: idag }
  } catch { return null }
}

export async function lavRapport(args) {
  const grundlag = await hentRapportGrundlag(args)
  return grundlag && maanedsRapport(grundlag)
}

export const rensKommentar = tekst => String(tekst ?? '').trim().slice(0, KOMMENTAR_MAX)

// Coachen sender: én ny række med tallene og kommentaren. sendt_at sættes af databasen til nu.
export async function sendRapport({ client, athleteId, rapport, kommentar } = {}) {
  if (!client || !athleteId || !rapport?.periode) return { error: 'mangler' }
  try {
    const { data, error } = await client.from(RAPPORT_TABEL).insert({ athlete_id: athleteId,
      periode_fra: rapport.periode.fra, periode_til: rapport.periode.til, label: rapport.periode.label,
      data: rapport, kommentar: rensKommentar(kommentar), sendt_at: new Date().toISOString() }).select(KOLONNER)
    return error ? { error } : { row: Array.isArray(data) ? data[0] ?? null : data }
  } catch (error) { return { error } }
}
