import { addCalendarDays, calendarDay } from '../../calendarDate.js'
import { u7Enabled } from '../u7/flag.mjs'
import { readCoachDaily } from '../u7/coachData.mjs'
import { stilstandHarToppen } from '../../coachBriefingRules.js'
import { flatLog } from './coachAttention.mjs'
import { medResten } from '../../supabaseSider.mjs'

// L1 (U3-planen afsnit 2): readiness og noter for coachens synlige atleter.
// R2: der hentes loft plus 1. Rammer en af de to dele loftet eller fejler den,
// er hele L1 ufuldstændig, og ingen af de nye grunde vises for nogen.
export const L1_CAPS = Object.freeze({ readiness: 2000, notes: 1000, messages: 1000 })

// Ordre 3419: serveren giver højst 1000 rækker pr. svar, så loft plus 1 kom aldrig tilbage, og et
// afskåret svar så komplet ud. Et fuldt svar fortsætter nu side for side op til loft plus 1.
async function capped(build, cap) {
  try {
    const result = await medResten(build, await build().limit(cap + 1), { loft: cap + 1 })
    if (result?.error || !Array.isArray(result?.data) || result.data.length > cap) return null
    return result.data
  } catch {
    return null
  }
}

// Ordre 1545: stilstand fra briefingens SQL-regel (samme RPC som indbakken), og for de atleter
// der står stille, løftenes sæt i perioden (sprunget, fejlet). Én læsning pr. atlet, så loftet
// gælder hver atlet for sig. Fejler noget, er stilstand null for alle eller for den ene atlet;
// resten af L1 er upåvirket.
export const STILSTAND_DAGE = 26 * 7
// Ordre 1547: sætlæsningen henter kun det, reglen bruger. Løftet: et bredt navnefilter i samme kald
// (stilstandUdeSaet klassificerer selv bagefter, så filteret må gerne tage for meget med). Perioden:
// først toppen plus de stillestående uger (stalled + 2 uger); ligger toppen ikke der, 26 uger som før.
// Fejler navnefilteret, læses uden det. Svaret gemmes pr. klient i STILSTAND_GEM_MS, så takten på
// 60 sekunder ikke kalder RPC'en og sætlæsningen hver gang; en fejl gemmes aldrig.
// Kun ASCII i mønstrene: ILIKE folder ikke altid Æ og æ i databasen, så æ er et jokertegn (b_nk, b__nk for ae).
export const STILSTAND_NAVNE = Object.freeze({ Squat: ['squat'], 'Bænk': ['b_nk', 'b__nk', 'bench'], 'Dødløft': ['dl'], 'Sumo dødløft': ['dl'] })
export const stilstandKortDage = stalled => Math.min(STILSTAND_DAGE, (stalled + 2) * 7)
export const STILSTAND_GEM_MS = 15 * 60 * 1000
const gemt = new WeakMap()
// Ordre 1562: intet loft, der tavst taber grunden. Sættene læses side for side fra de nyeste (faldende
// logged_at og id) og stopper, så snart toppen og de stillestående uger efter den er med, eller ved en tom
// side. Ældre sæt ændrer ikke svaret (stilstandUdeSaet tæller fra ugen efter toppen). Når grænsen på
// STILSTAND_SIDER sider nås uden toppen, bruges de nyeste rækker og svaret får loft: true; sprungne og
// fejlede sæt i dem ligger i de stillestående uger, så "Spørg atleten først" stadig er rigtig.
export const STILSTAND_SIDE = 500
export const STILSTAND_SIDER = 8
async function readPages(build, done) {
  const rows = []
  try {
    for (let side = 0; side < STILSTAND_SIDER; side++) {
      const result = await build().range(rows.length, rows.length + STILSTAND_SIDE - 1)
      if (result?.error || !Array.isArray(result?.data)) return null
      if (!result.data.length) return { rows, loft: false }
      rows.push(...result.data)
      if (done(rows)) return { rows, loft: false }
    }
  } catch {
    return null
  }
  return { rows, loft: true }
}
async function readLiftLogs(client, signal, day) {
  const lift = signal.o_metrics.lift, stalled = Number(signal.o_metrics.stalled_weeks)
  const navne = STILSTAND_NAVNE[lift]
  const harToppen = rows => stilstandHarToppen(rows.map(flatLog), lift, stalled)
  const read = (dage, filter) => readPages(() => {
    let query = client.from('exercise_logs')
      .select(`id, athlete_id, logged_at, weight, reps_completed, skipped, exercises${filter ? '!inner' : ''}(name, session_id, sessions(weeks(week_number, block_name)))`)
      .eq('athlete_id', signal.o_athlete_id).or('skipped.eq.true,reps_completed.lte.8')
    if (filter) query = query.or(navne.map(navn => `name.ilike.*${navn}*`).join(','), { referencedTable: 'exercises' })
    return query.gte('logged_at', `${addCalendarDays(day, -dage)}T00:00:00Z`)
      .order('logged_at', { ascending: false }).order('id', { ascending: false })
  }, harToppen)
  const withFallback = async dage => (navne ? await read(dage, true) : null) ?? read(dage, false)
  const kort = stilstandKortDage(stalled)
  let svar = await withFallback(kort)
  if (svar && !svar.loft && kort < STILSTAND_DAGE && !harToppen(svar.rows)) svar = await withFallback(STILSTAND_DAGE)
  if (!svar) return { logs: null }
  return { logs: svar.rows.reverse(), ...(svar.loft ? { loft: true } : {}) }
}
async function readStagnationNow(client, ids, day) {
  try {
    if (typeof client.rpc !== 'function') return null
    const result = await client.rpc('entropi_training_signals_v1')
    if (result?.error || !Array.isArray(result?.data)) return null
    const signals = result.data.filter(r => r?.o_detector === 'stagnation' && ids.includes(r.o_athlete_id) &&
      (r.o_severity === 'alert' || r.o_severity === 'context') && Number(r.o_metrics?.stalled_weeks) >= 3 && typeof r.o_metrics?.lift === 'string')
    const out = {}
    await Promise.all(signals.map(async signal => {
      out[signal.o_athlete_id] = { signal, ...await readLiftLogs(client, signal, day) }
    }))
    return out
  } catch {
    return null
  }
}
async function readStagnation(client, ids, day, now = Date.now()) {
  const key = JSON.stringify([day, ids])
  const hit = gemt.get(client)
  if (hit && hit.key === key && now - hit.at < STILSTAND_GEM_MS) return hit.value
  const value = await readStagnationNow(client, ids, day)
  const ok = value !== null && Object.values(value).every(v => v.logs !== null)
  if (ok) gemt.set(client, { key, at: now, value })
  return value
}

// U7: med flaget læses også søvn og smerte fra tracking_daily_v1. Mangler tabellen, er daily null,
// og L1 er komplet som før; dagsdata gør aldrig resten ufuldstændigt.
export async function readCoachAttention(client, athleteIds, today, { daily = u7Enabled('coachData'), now } = {}) {
  const day = calendarDay(today)
  const ids = Array.isArray(athleteIds) ? [...new Set(athleteIds.filter(id => typeof id === 'string' && id))].sort() : []
  const base = { day, ids, complete: false, readiness: null, notes: null, daily: null, messages: null }
  if (!client || typeof client.from !== 'function' || !day) return base
  if (!ids.length) return { ...base, complete: true, readiness: [], notes: [], messages: [] }
  const [readiness, notes, dayRows, stagnation, messages] = await Promise.all([
    capped(() => client.from('readiness_logs').select('athlete_id, logged_date, readiness_score, soreness_level')
      .in('athlete_id', ids).gte('logged_date', addCalendarDays(day, -35)).order('logged_date').order('id'), L1_CAPS.readiness),
    // Danske dage: hent fra dagen før, så tidszonen aldrig taber en note. Modellen filtrerer på dansk dato.
    capped(() => client.from('exercise_logs').select('athlete_id, logged_at, note')
      .in('athlete_id', ids).not('note', 'is', null).gte('logged_at', `${addCalendarDays(day, -15)}T00:00:00Z`).order('logged_at').order('id'), L1_CAPS.notes),
    daily ? readCoachDaily(client, ids, day).catch(() => null) : null,
    readStagnation(client, ids, day, now),
    // Ordre 2747: atletens egne beskeder (kolonnerne fra Indbakken). Som daily gør en fejlet læsning
    // kun beskederne null; resten af L1 er komplet som før.
    capped(() => client.from('messages').select('id, athlete_id, sender_role, content, created_at')
      .in('athlete_id', ids).eq('sender_role', 'athlete').gte('created_at', `${addCalendarDays(day, -15)}T00:00:00Z`).order('created_at').order('id'), L1_CAPS.messages),
  ])
  return { ...base, complete: readiness !== null && notes !== null, readiness, notes, daily: Array.isArray(dayRows) ? dayRows : null,
    messages, ...(stagnation ? { stagnation } : {}) }
}

// Rækkerne for én atlet, eller null når L1 ikke er komplet for netop dette sæt atleter og denne dag.
export function attentionFor(result, athleteId, day) {
  if (!result?.complete || result.day !== day || !result.ids.includes(athleteId)) return null
  return {
    readiness: result.readiness.filter(r => r?.athlete_id === athleteId),
    notes: result.notes.filter(r => r?.athlete_id === athleteId),
    daily: Array.isArray(result.daily) ? result.daily.filter(r => r?.athlete_id === athleteId) : null,
    messages: Array.isArray(result.messages) ? result.messages.filter(r => r?.athlete_id === athleteId) : null,
    ...(result.stagnation?.[athleteId] ? { stagnation: result.stagnation[athleteId] } : {}),
  }
}

// Takten fra U2's forside: ved start, ved focus og visibilitychange til synlig,
// og hvert 60. sekund, mens siden er synlig. Singleflight; et svar, der kommer
// efter stop eller efter et nyere svar, kasseres.
export const ATTENTION_REFRESH_MS = 60 * 1000
export function startAttentionRefresh(load, onResult, {
  doc = globalThis.document, win = globalThis.window, timers = globalThis, intervalMs = ATTENTION_REFRESH_MS,
} = {}) {
  let stopped = false, inFlight = null, issued = 0, applied = 0
  const visible = () => !doc || doc.visibilityState === undefined || doc.visibilityState === 'visible'
  const run = () => {
    if (stopped || inFlight) return inFlight
    const ticket = ++issued
    let started
    try { started = Promise.resolve(load()) } catch (error) { started = Promise.reject(error) }
    inFlight = started.then(result => {
      if (!stopped && ticket > applied) { applied = ticket; onResult(result) }
    }, () => {}).finally(() => { inFlight = null })
    return inFlight
  }
  const whenVisible = () => { if (visible()) run() }
  run()
  win?.addEventListener?.('focus', whenVisible)
  doc?.addEventListener?.('visibilitychange', whenVisible)
  const interval = timers.setInterval(whenVisible, intervalMs)
  return {
    refresh: whenVisible,
    stop() {
      stopped = true
      win?.removeEventListener?.('focus', whenVisible)
      doc?.removeEventListener?.('visibilitychange', whenVisible)
      timers.clearInterval(interval)
    },
  }
}
