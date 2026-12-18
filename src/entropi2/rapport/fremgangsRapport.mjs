// Ordre 4408 (Marc 18. dec.: "Atletens fremgangsrapport", månedlig rapport med e1RM og top sets, vægt, logget pas og
// måltider, med en kort kommentar fra coachen). Hentning til maanedsRapport (4407), afsendelse som øjebliksbillede i
// fremgangsrapport_v1 (migration 20261218170000_fremgangsrapport_4408.sql) og atletens læsning af sendte rapporter.
// Ingen push. Fejl giver null eller { error }; intet gættes.
import { fremgangLogsQuery } from '../../fremgangLogs.js'
import { addCalendarDays, calendarDay } from '../../calendarDate.js'
import { weightTrend } from '../tracking/weightTrend.mjs'
import { maanedsRapport, rapportPeriode } from './maanedsRapport.mjs'

export const RAPPORT_TABEL = 'fremgangsrapport_v1'
export const KOMMENTAR_MAX = 500
const KOLONNER = 'id, athlete_id, periode_fra, periode_til, label, data, kommentar, sendt_at'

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

// Alt det, maanedsRapport skal bruge for perioden og perioden før. null ved enhver fejl.
export async function hentRapportGrundlag({ client, athleteId, maaned, today } = {}) {
  const idag = calendarDay(today)
  const periode = idag && rapportPeriode(maaned, idag)
  if (!client || typeof client.from !== 'function' || typeof athleteId !== 'string' || !athleteId || !periode) return null
  const fra = periode.forrige.fra
  try {
    const [logs, weeks, vaegt, kost] = await Promise.all([
      fremgangLogsQuery(client, athleteId),
      client.from('weeks').select('*, sessions(*, exercises(*))').eq('athlete_id', athleteId)
        .gte('start_date', addCalendarDays(fra, -6)).lte('start_date', periode.til).order('start_date'),
      client.from('weight_logs').select('athlete_id, weight, logged_at, created_at').eq('athlete_id', athleteId)
        .gte('logged_at', fra).lte('logged_at', periode.til).order('logged_at'),
      client.from('meal_logs').select('date, meal').eq('athlete_id', athleteId).gte('date', fra).lte('date', periode.til),
    ])
    if ([logs, weeks, vaegt, kost].some(r => r?.error || !Array.isArray(r?.data))) return null
    return { logs: logs.data, weeks: weeks.data.map(sorterUge),
      vejninger: weightTrend(vaegt.data, athleteId, periode.til).daily.map(d => ({ date: d.date, weight: d.weight })),
      kost: kost.data, kostBruges: kost.data.length > 0, maaned, today: idag }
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

// Atletens sendte rapporter, nyeste først. Databasen viser kun sendte; filteret her er en ekstra sikring.
// Uden klient bruges appens egen (atletens login), som AtletUgevideo på Hjem.
export async function laesSendteRapporter({ client, athleteId } = {}) {
  if (typeof athleteId !== 'string' || !athleteId) return null
  try {
    const database = client ?? (await import('../../supabase.js')).supabase
    const { data, error } = await database.from(RAPPORT_TABEL).select(KOLONNER).eq('athlete_id', athleteId)
      .not('sendt_at', 'is', null).order('sendt_at', { ascending: false }).limit(12)
    if (error || !Array.isArray(data)) return null
    return data.filter(r => r?.sendt_at && r.data && typeof r.data === 'object')
  } catch { return null }
}

// Hjem-linjen: seneste sendte rapport, som atleten ikke har åbnet på denne enhed.
const SET_NOEGLE = 'entropi-fremgangsrapport-set-4408'
export function rapportSet(id, storage = globalThis.localStorage) {
  try { return !!id && (storage?.getItem(SET_NOEGLE) || '').split(',').includes(id) } catch { return false }
}
export function markerRapportSet(id, storage = globalThis.localStorage) {
  try {
    const set = (storage?.getItem(SET_NOEGLE) || '').split(',').filter(Boolean)
    if (id && !set.includes(id)) storage?.setItem(SET_NOEGLE, [...set, id].slice(-24).join(','))
  } catch { /* privat tilstand: linjen bliver bare stående */ }
}
export function hjemLinjeTekst(row) {
  const maaned = String(row?.label || '').split(' ')[0]
  return maaned ? `Din rapport for ${maaned} er klar` : 'Din rapport er klar'
}
