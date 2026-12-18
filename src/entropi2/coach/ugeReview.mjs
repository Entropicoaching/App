// Ordre 4404 (Marc 18. dec.: "Ugentlig review ét sted"): coachens ugereview for én atlet og én uge, mandag til
// søndag i København. Ren samling af de regler, appen allerede har: top set og e1RM fra hovedloeftUger (4228,
// antagne sæt tæller ikke, 3285), vægt fra weightTrend og ugeVaegt (4285, her med 3 vejninger pr. uge), kost
// uden dagskvitteringer, ulæste efter ulaesteTalPrAtlet (3949). Mangler data, står feltet som mangler, aldrig 0.
// Læseren henter alle coachens atleter i et fast antal forespørgsler; "set" gemmes i coach_signal_actions.
import { addCalendarDays, calendarDay } from '../../calendarDate.js'
import { ugenoegle } from '../../volume/ugenoegle.js'
import { hovedloeftUger } from '../session/fremgang/topSetFremgang.mjs'
import { weightTrend } from '../tracking/weightTrend.mjs'
import { ugeVaegt, aendringTekst } from '../nutrition/ugeVaegt.mjs'
import { ulaesteTalPrAtlet } from './ulaesteTal.mjs'
import { isDayReceipt } from '../../mealEvidence.mjs'
import { parseInputNumber } from '../../inputValues.js'

export const UGE_VEJNINGER = 3
export const MANGLER = 'mangler'
export const FOR_FAA_VEJNINGER = 'for få vejninger'
export const UGEREVIEW_DETECTOR = 'entropi2_ugereview_set'
const SIGNAL_TABLE = 'coach_signal_actions'
const LOFT = 1000
const civil = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const liste = v => Array.isArray(v) ? v : []
const tal = v => { const n = parseInputNumber(v); return Number.isFinite(n) ? n : null }
const runde = (n, d = 1) => n === null ? null : Math.round(n * 10 ** d) / 10 ** d

// Mandagen i ugen, som dagen (eller tidsstemplet) falder i, i København.
export function ugeMandag(value) {
  const day = calendarDay(value)
  if (!day) return null
  const ugedag = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7
  return addCalendarDays(day, -ugedag)
}
const iUgen = (day, mandag) => civil(day) && day >= mandag && day <= addCalendarDays(mandag, 6)

function checkinFor(rows, mandag) {
  const row = liste(rows).filter(r => r?.week_start === mandag && r.sent_at).sort((a, b) => String(b.sent_at).localeCompare(String(a.sent_at)))[0]
  if (!row) return { status: MANGLER }
  const v = x => tal(x) ?? MANGLER
  const kommentar = typeof row.comment === 'string' && row.comment.trim() ? row.comment.trim() : null
  return { status: 'indsendt', sendt: row.sent_at, soevn: v(row.sleep_hours), energi: v(row.energy), stress: v(row.stress),
    smerte: v(row.pain), kommentar }
}

// Programugen, hvis start ligger i ugen (eller ugen falder i den), og dens planlagte pas.
function pasFor(weeks, logs, mandag) {
  const uge = liste(weeks).find(w => civil(w?.start_date) && w.start_date <= addCalendarDays(mandag, 6) && w.start_date > addCalendarDays(mandag, -7))
  const planIds = uge && Array.isArray(uge.sessions) ? uge.sessions.map(s => s?.id).filter(Boolean) : null
  const pas = new Set()
  for (const row of liste(logs)) {
    if (!row || row.skipped === true || !iUgen(calendarDay(row.logged_at), mandag)) continue
    const ex = Array.isArray(row.exercises) ? row.exercises[0] : row.exercises
    const session = Array.isArray(ex?.sessions) ? ex.sessions[0] : ex?.sessions
    pas.add(session?.id || `dag ${calendarDay(row.logged_at)}`)
  }
  const planlagt = planIds && planIds.length ? planIds.length : MANGLER
  return { planlagt, gennemfoert: pas.size,
    tekst: planlagt === MANGLER ? `${pas.size} pas logget, intet program for ugen` : `${pas.size} af ${planlagt} pas gennemført` }
}

function topSetsFor(logs, mandag) {
  const forrige = addCalendarDays(mandag, -7), slut = addCalendarDays(mandag, 6)
  const rows = liste(logs).filter(r => { const d = calendarDay(r?.logged_at); return civil(d) && d >= forrige && d <= slut })
  const nu = ugenoegle(mandag), foer = ugenoegle(forrige)
  return hovedloeftUger(rows, { uger: 2 }).map(loeft => {
    const pick = key => { const u = loeft.uger.find(x => x.uge === key); return u ? { kg: u.weight, reps: u.reps, rpe: u.rpe ?? null, e1rm: u.e1rm, ...(u.rpePlan != null ? { rpePlan: u.rpePlan } : {}) } : null }
    const denne = pick(nu), sidste = pick(foer)
    return { key: loeft.key, label: loeft.label, denne: denne ?? MANGLER, sidste: sidste ?? MANGLER,
      aendringKg: denne && sidste ? runde(denne.kg - sidste.kg) : null, aendringE1rm: denne && sidste ? denne.e1rm - sidste.e1rm : null }
  }).filter(l => l.denne !== MANGLER)
}

function vaegtFor(rows, athleteId, mandag) {
  const soendag = addCalendarDays(mandag, 6)
  const dage = weightTrend(liste(rows), athleteId, soendag).daily.map(d => ({ date: d.date, weight: d.weight }))
  const uge = ugeVaegt(dage, soendag)
  if (uge.days < UGE_VEJNINGER) return { status: FOR_FAA_VEJNINGER, vejninger: uge.days }
  const aendring = uge.previousDays >= UGE_VEJNINGER && uge.previousAverage !== null ? uge.average - uge.previousAverage : null
  return { status: 'ok', vejninger: uge.days, snit: runde(uge.average), aendring: aendring === null ? FOR_FAA_VEJNINGER : runde(aendring),
    tekst: aendring === null ? 'ugen før har for få vejninger' : aendringTekst(aendring) }
}

// Planens godkendte dagsmål vinder (4312); ellers profilens mål. Uden plan og uden logning: intet kostafsnit.
function kostFor(meals, planDays, targets, mandag) {
  const plan = liste(planDays).filter(d => d?.state === 'approved' && iUgen(d.date, mandag))
  const dage = new Map()
  for (const row of liste(meals)) {
    if (!row || !iUgen(row.date, mandag) || isDayReceipt(row)) continue
    const sum = dage.get(row.date) ?? { kcal: 0, protein: 0, kendt: true }
    const kcal = tal(row.kcal), protein = tal(row.protein)
    if (kcal === null || protein === null) sum.kendt = false
    else { sum.kcal += kcal; sum.protein += protein }
    dage.set(row.date, sum)
  }
  if (!plan.length && !dage.size) return null
  const kendte = [...dage.values()].filter(d => d.kendt)
  const snit = key => kendte.length ? Math.round(kendte.reduce((s, d) => s + d[key], 0) / kendte.length) : MANGLER
  const planSnit = key => { const v = plan.map(d => tal(d.targets?.[key])).filter(n => n > 0); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null }
  const profil = key => { const n = tal(targets?.[`${key}_target`]); return n > 0 ? Math.round(n) : null }
  const kilde = plan.length ? 'kostplan' : (profil('kcal') || profil('protein')) ? 'profil' : null
  const maal = key => (kilde === 'kostplan' ? planSnit(key) : kilde === 'profil' ? profil(key) : null) ?? MANGLER
  return { dageLogget: dage.size, kcalSnit: snit('kcal'), proteinSnit: snit('protein'), kcalMaal: maal('kcal'), proteinMaal: maal('protein'), maalKilde: kilde ?? MANGLER }
}

// atletdata: { athleteId, checkins, weeks, logs, weights, meals, planDays, targets, messages, videos }; uge: en dag i ugen.
export function ugeReview(atletdata, uge, now = new Date()) {
  const mandag = ugeMandag(uge), d = atletdata ?? {}
  if (!mandag || typeof d.athleteId !== 'string' || !d.athleteId) return null
  const soendag = addCalendarDays(mandag, 6)
  const ulaeste = d.messages === null || d.videos === null ? null
    : ulaesteTalPrAtlet({ messages: liste(d.messages), videos: liste(d.videos) }).perAtlet.get(d.athleteId)
  return {
    athleteId: d.athleteId, uge: { fra: mandag, til: soendag, noegle: ugenoegle(mandag) },
    afsluttet: (calendarDay(now) ?? '') > soendag,
    checkin: d.checkins === null ? { status: MANGLER } : checkinFor(d.checkins, mandag),
    pas: d.logs === null ? null : pasFor(d.weeks, d.logs, mandag),
    topSets: d.logs === null ? null : topSetsFor(d.logs, mandag),
    vaegt: d.weights === null ? null : vaegtFor(d.weights, d.athleteId, mandag),
    kost: d.meals === null ? null : kostFor(d.meals, d.planDays, d.targets, mandag),
    ulaeste: d.messages === null || d.videos === null ? MANGLER : { beskeder: ulaeste?.beskeder ?? 0, videoer: ulaeste?.videoer ?? 0 },
  }
}

// Set-markeringen: én række pr. coach og atlet; fingerprint er gyldig JSON med de senest sete uger (højst 12).
export const setUger = row => {
  try { const v = JSON.parse(row?.signal_fingerprint ?? 'null'); return Array.isArray(v?.uger) ? v.uger.filter(civil) : [] } catch { return [] }
}
export function setRaekke(coachId, athleteId, mandag, tidligere = [], now = new Date()) {
  const at = now.toISOString(), uger = [...new Set([mandag, ...tidligere])].filter(civil).sort().reverse().slice(0, 12)
  return { coach_id: coachId, athlete_id: athleteId, detector: UGEREVIEW_DETECTOR, signal_fingerprint: JSON.stringify({ uger }),
    acknowledged_at: at, snoozed_until: null, updated_at: at }
}

// Klar til review: indsendt check-in eller afsluttet uge, og ugen er ikke markeret som set.
export function klarTilReview(reviews, set = {}) {
  return liste(reviews).filter(r => r && (r.checkin?.status === 'indsendt' || r.afsluttet)
    && !liste(set[r.athleteId]).includes(r.uge.fra))
}

const harKlient = c => c && typeof c.from === 'function'
const rows = async q => { try { const r = await q.limit(LOFT); return !r || r.error || !Array.isArray(r.data) || r.data.length >= LOFT ? null : r.data } catch { return null } }

// Én læsning for alle atleter og to uger (ugen og ugen før), så sidste uge også kan reviewes. Faste 9 forespørgsler,
// uanset antal atleter. En fejlet eller afskåret tabel giver null, og kun det afsnit står som mangler.
export async function laesUgeReview(client, { coachId, athleteIds, uge } = {}) {
  const ids = [...new Set(liste(athleteIds).filter(id => typeof id === 'string' && id))].sort()
  const mandag = ugeMandag(uge)
  if (!harKlient(client) || typeof coachId !== 'string' || !coachId || !ids.length || !mandag) return null
  const fra = addCalendarDays(mandag, -14), forrige = addCalendarDays(mandag, -7), til = addCalendarDays(mandag, 6)
  const [checkins, weeks, logs, weights, meals, targets, messages, videos, sete] = await Promise.all([
    rows(client.from('weekly_checkin_v1').select('athlete_id,week_start,sleep_hours,energy,stress,pain,comment,sent_at')
      .in('athlete_id', ids).gte('week_start', forrige).lte('week_start', mandag)),
    rows(client.from('weeks').select('id,athlete_id,start_date,sessions(id)').in('athlete_id', ids)
      .gte('start_date', addCalendarDays(forrige, -6)).lte('start_date', til)),
    rows(client.from('exercise_logs').select('athlete_id,exercise_id,set_number,weight,reps_completed,rpe_actual,rpe_planned,skipped,note,logged_at,exercises(name,sessions(id))')
      .in('athlete_id', ids).gte('logged_at', `${addCalendarDays(fra, -1)}T00:00:00Z`).lte('logged_at', `${addCalendarDays(til, 1)}T23:59:59Z`)),
    rows(client.from('weight_logs').select('athlete_id,weight,logged_at,created_at').in('athlete_id', ids).gte('logged_at', fra).lte('logged_at', til)),
    rows(client.from('meal_logs').select('athlete_id,date,meal,kcal,protein').in('athlete_id', ids).gte('date', forrige).lte('date', til)),
    rows(client.from('athletes').select('id,kcal_target,protein_target').in('id', ids)),
    rows(client.from('messages').select('id,athlete_id,sender_role,category,read_by_coach,created_at').in('athlete_id', ids)
      .gte('created_at', `${addCalendarDays(mandag, -56)}T00:00:00Z`)),
    rows(client.from('video_analyses').select('id,athlete_id,status,source_mode,created_at').in('athlete_id', ids)
      .eq('status', 'draft').is('coach_dismissed_at', null)),
    rows(client.from(SIGNAL_TABLE).select('athlete_id,signal_fingerprint').eq('coach_id', coachId).eq('detector', UGEREVIEW_DETECTOR)),
  ])
  const af = (list, key = 'athlete_id') => id => list === null ? null : list.filter(r => r?.[key] === id)
  const data = ids.map(id => ({ athleteId: id, checkins: af(checkins)(id), weeks: af(weeks)(id) ?? [], logs: af(logs)(id),
    weights: af(weights)(id), meals: af(meals)(id), targets: targets?.find(t => t?.id === id) ?? null, planDays: [],
    messages: af(messages)(id), videos: af(videos)(id) }))
  const set = {}
  for (const r of sete ?? []) if (typeof r?.athlete_id === 'string') set[r.athlete_id] = setUger(r)
  return { mandag, forrige, data, set, setKendt: sete !== null }
}

export async function gemUgeReviewSet(client, coachId, athleteId, mandag, tidligere, now) {
  if (!harKlient(client) || typeof coachId !== 'string' || !coachId || typeof athleteId !== 'string' || !athleteId || !civil(mandag)) return false
  try {
    const { error } = await client.from(SIGNAL_TABLE).upsert(setRaekke(coachId, athleteId, mandag, tidligere, now), { onConflict: 'coach_id,athlete_id,detector' })
    return !error
  } catch {
    return false
  }
}
