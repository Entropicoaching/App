// Ordre 2969: Indbakken viser "Check-in uge NN" i atletens eksisterende række, når atleten har sendt sit ugentlige
// check-in (weekly_checkin_v1) efter coachens sidste åbning af atleten. Læst-markøren er coach_signal_actions
// (som Set og kvittering) under en egen detector; ingen ny tabel. Mangler tabellen, eller fejler en læsning,
// vises intet. Skriver kun coachens egen markør, aldrig atletens check-in.
import { activityDay } from '../../dashboard/coachInactive.mjs'
export const CHECKIN_DETECTOR = 'entropi2_checkin_set'
export const CHECKIN_DAGE = 14
const WEEKLY = 'weekly_checkin_v1'
const SIGNAL_TABLE = 'coach_signal_actions'
const harKlient = client => client && typeof client.from === 'function'
const stamp = value => typeof value === 'string' ? Date.parse(value) : NaN

// ISO-ugenummer for en dato som ÅÅÅÅ-MM-DD (check-in'ens mandag). null ved ugyldig dato.
export function ugeNummer(weekStart) {
  if (typeof weekStart !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) return null
  const d = new Date(`${weekStart}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return null
  const dag = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dag)
  return Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7)
}
export const checkinTekst = signal => {
  const uge = ugeNummer(signal?.week_start)
  return uge ? `Check-in uge ${uge}` : null
}

// Ordre 3055 (Marc 6. dec.: check-in skal "give feedback"): fem ens linjer skilte ikke smerte og manglende logs ud.
// Linjen får én kort tilføjelse, når det er vigtigt: "smerte 6/10" ved smerte 5 eller mere og "0 af 3 pas logget",
// når under halvdelen af ugens pas har et log. Smerten er check-in'ens egen pain; pas og logs er de kalenderuger og
// aktivitetsrækker, forsiden allerede læser. Mangler et tal, eller kan læsningen ikke bære det, er linjen som før.
export const SMERTE_GRAENSE = 5
const smerteTal = v => Number.isInteger(v) && v >= 0 && v <= 10 ? v : null
const dagNr = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? Date.parse(`${d}T00:00:00Z`) / 86400000 : NaN
const logDag = v => dagNr(activityDay(v))

// { logget, planlagt } for programugen, som check-in'ens uge falder i, eller null. weeks er atletens kalenderuger
// (session_count), logs er forsidens aktivitetslæsning { usable, complete, rows }. Rækkerne er nyeste først; er
// læsningen afskåret ved loftet, tæller den kun, når den ældste række ligger før ugen, så ugen er hel.
export function checkinLogTal(athleteId, signal, weeks, logs) {
  const ws = dagNr(signal?.week_start)
  if (!Number.isFinite(ws) || !Array.isArray(weeks) || logs?.usable !== true || !Array.isArray(logs.rows)) return null
  const uge = weeks.find(w => { const s = dagNr(w?.start_date); return Number.isFinite(s) && s <= ws && ws < s + 7 })
  const planlagt = Number(uge?.session_count)
  if (!Number.isInteger(planlagt) || planlagt <= 0) return null
  const start = dagNr(uge.start_date), dage = logs.rows.map(r => logDag(r?.logged_at))
  if (dage.some(d => !Number.isFinite(d))) return null
  if (logs.complete !== true && !(Math.min(...dage) < start)) return null
  const pas = new Set()
  logs.rows.forEach((r, i) => {
    if (r?.athlete_id !== athleteId || r.skipped === true || dage[i] < start || dage[i] >= start + 7) return
    const session = Array.isArray(r.exercises) ? r.exercises[0]?.sessions : r.exercises?.sessions
    pas.add(typeof session?.id === 'string' && session.id ? session.id : `dag ${dage[i]}`)
  })
  return { logget: Math.min(pas.size, planlagt), planlagt }
}

// rang 0: smerte 5 eller mere, 1: under halvdelen logget, 2: resten. tekst er linjen med tilføjelserne.
export function checkinVigtigt(signal, logTal = null) {
  const tekst = checkinTekst(signal)
  if (!tekst) return null
  const smerte = smerteTal(signal.pain)
  const ondt = smerte !== null && smerte >= SMERTE_GRAENSE
  const lav = Boolean(logTal) && logTal.logget * 2 < logTal.planlagt
  const tillaeg = [ondt && `smerte ${smerte}/10`, lav && `${logTal.logget} af ${logTal.planlagt} pas logget`].filter(Boolean)
  return { rang: ondt ? 0 : lav ? 1 : 2, tekst: [tekst, ...tillaeg].join(' · ') }
}

// { [athleteId]: { week_start, sent_at } } for den nyeste afsendelse pr. atlet, som er nyere end markøren
// og højst CHECKIN_DAGE dage gammel. Rene data ind, så den er let at prøve.
export function checkinSignaler(checkins, markoerer, now = new Date()) {
  const out = {}
  const loft = now.getTime() - CHECKIN_DAGE * 86400000
  for (const row of Array.isArray(checkins) ? checkins : []) {
    const sent = stamp(row?.sent_at)
    if (typeof row?.athlete_id !== 'string' || !row.athlete_id || !Number.isFinite(sent) || sent < loft || !ugeNummer(row.week_start)) continue
    const set = stamp(markoerer?.[row.athlete_id])
    if (Number.isFinite(set) && sent <= set) continue
    const old = out[row.athlete_id]
    if (!old || sent > stamp(old.sent_at)) out[row.athlete_id] = { week_start: row.week_start, sent_at: row.sent_at,
      ...(smerteTal(row.pain) !== null ? { pain: row.pain } : {}) }
  }
  return out
}

// null ved enhver fejl (så intet vises); ellers signalerne.
export async function hentCheckinSignaler(client, coachId, athleteIds, now = new Date()) {
  const ids = Array.isArray(athleteIds) ? [...new Set(athleteIds.filter(id => typeof id === 'string' && id))] : []
  if (!harKlient(client) || typeof coachId !== 'string' || !coachId || !ids.length) return null
  try {
    const fra = new Date(now.getTime() - CHECKIN_DAGE * 86400000).toISOString()
    const [checkins, marks] = await Promise.all([
      client.from(WEEKLY).select('athlete_id, week_start, sent_at, pain').in('athlete_id', ids).gte('sent_at', fra),
      client.from(SIGNAL_TABLE).select('athlete_id, acknowledged_at').eq('coach_id', coachId).eq('detector', CHECKIN_DETECTOR),
    ])
    if (checkins?.error || marks?.error || !Array.isArray(checkins?.data) || !Array.isArray(marks?.data)) return null
    const markoerer = {}
    for (const m of marks.data) if (typeof m?.athlete_id === 'string' && typeof m.acknowledged_at === 'string') markoerer[m.athlete_id] = m.acknowledged_at
    return checkinSignaler(checkins.data, markoerer, now)
  } catch {
    return null
  }
}

export async function gemCheckinSet(client, coachId, athleteId, now = new Date()) {
  if (!harKlient(client) || typeof coachId !== 'string' || !coachId || typeof athleteId !== 'string' || !athleteId) return false
  try {
    const at = now.toISOString()
    const { error } = await client.from(SIGNAL_TABLE).upsert({ coach_id: coachId, athlete_id: athleteId, detector: CHECKIN_DETECTOR,
      signal_fingerprint: null, acknowledged_at: at, snoozed_until: null, updated_at: at }, { onConflict: 'coach_id,athlete_id,detector' })
    return !error
  } catch {
    return false
  }
}
