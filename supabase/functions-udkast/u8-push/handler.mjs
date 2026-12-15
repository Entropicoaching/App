// U8 del 3: edge-funktionen u8-push. UDKAST, ikke deployet.
// To handlinger:
//   {action:'public-key'}  appen henter den offentlige VAPID-nøgle. Uden nøgle: null (appen er som U7).
//   {action:'send'}        kaldes hvert 5. minut af Supabase Cron med headeren x-u8-cron.
//                          Sender dagens påmindelse på atletens tidspunkt og besked om nye coachsvar.
// Nøglerne (aldrig i repoet): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT og U8_CRON_SECRET fra miljøet, hvis de
// findes; ellers laver funktionen dem selv ved første public-key-kald og gemmer dem i Supabase Vault (ordre 4219, noegler.mjs).
// SUPABASE_URL og SUPABASE_SERVICE_ROLE_KEY giver Supabase selv.
// Uden pakke D svarer databasen fejl, og der sendes intet.
// Ordre 4190: samme kørsel sender også coachens samlede push (runCoachSend), kun når coach_push_v1.aktiv er true.
import { u8Enabled } from '../../../src/entropi2/u8/flag.mjs'
import { importVapid, sendPush } from './webPush.mjs'
import { noeglerKilde } from './noegler.mjs'
import { copenhagen, reminderDue, newestPerEndpoint, reminderMessage, mealDaysOf, replyMessage } from './plan.mjs'
import { addCalendarDays } from '../../../src/calendarDate.js'
import { COACH_PUSH_TABEL, COACH_ENHEDER_TABEL, COACH_LOG_TABEL, coachPushBesked, iStilleTimer, logRaekker, nytTilCoach, valgFraRaekke } from '../../../src/entropi2/coach/coachPushRegler.mjs'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const REPLY_WINDOW_MS = 30 * 60 * 1000

function sameSecret(given, secret) {
  if (typeof given !== 'string' || typeof secret !== 'string' || secret.length < 32 || given.length !== secret.length) return false
  let diff = 0
  for (let i = 0; i < secret.length; i++) diff |= given.charCodeAt(i) ^ secret.charCodeAt(i)
  return diff === 0
}

// PostgREST med service_role. Kaster ved fejl, så en kørsel uden tabellerne stopper før afsendelse.
function rest({ url, key, http }) {
  return async (path, { method = 'GET', body, prefer } = {}) => {
    const response = await http(`${url}/rest/v1/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) } })
    if (!response.ok) throw Error(`${method} ${path.split('?')[0]}: ${response.status}`)
    const text = await response.text()
    return text ? JSON.parse(text) : null
  }
}
const list = values => `(${[...new Set(values)].map(v => `"${String(v).replace(/"/g, '')}"`).join(',')})`

export async function runSend({ db, now, send }) {
  const { day, minute } = copenhagen(now)
  const result = { reminders: 0, replies: 0, sent: 0, removed: 0, failed: 0 }
  const subscriptions = newestPerEndpoint(await db('push_subscriptions_v1?select=user_id,endpoint,p256dh,auth,created_at&limit=5000'))
  if (!subscriptions.length) return result
  const users = [...new Set(subscriptions.map(s => s.user_id))]
  const prefs = new Map((await db(`push_preferences_v1?select=user_id,remind_at,reminders_on,replies_on&user_id=in.${list(users)}`))
    .map(p => [p.user_id, p]))
  const athletes = await db(`athletes?select=id,user_id&user_id=in.${list(users)}`)
  const athletesOf = user => athletes.filter(a => a.user_id === user).map(a => a.id)
  const claim = rows => db('push_log_v1?on_conflict=user_id,kind,ref', { method: 'POST', body: rows,
    prefer: 'resolution=ignore-duplicates,return=representation' })
  const unclaim = (user, kind, refs) => db(`push_log_v1?user_id=eq.${encodeURIComponent(user)}&kind=eq.${kind}&ref=in.${list(refs)}`, { method: 'DELETE' })
  // Sender til brugerens telefoner. Nåede beskeden ingen telefon, og var der en fejl (ikke kun
  // afmeldte telefoner), fjernes markeringen igen, så næste kørsel prøver igen.
  async function deliver(user, message, ttl, release) {
    let delivered = 0, failed = 0
    for (const subscription of subscriptions.filter(s => s.user_id === user)) {
      try {
        const answer = await send(subscription, JSON.stringify(message), ttl)
        if (answer.status >= 200 && answer.status < 300) { delivered++; result.sent++ }
        else if (answer.gone) {
          await db(`push_subscriptions_v1?user_id=eq.${encodeURIComponent(user)}&endpoint=eq.${encodeURIComponent(subscription.endpoint)}`, { method: 'DELETE' })
          result.removed++
        } else { failed++; result.failed++ }
      } catch { failed++; result.failed++ }
    }
    if (!delivered && failed) await release().catch(() => {})
    return delivered
  }

  // Påmindelser: kun brugere med en atletprofil, påmindelser slået til og tidspunktet nået.
  // De sendes færdigt, før coachsvarene hentes, så en fejl der ikke koster dagens påmindelse.
  const due = users.filter(u => prefs.get(u)?.reminders_on === true && reminderDue(prefs.get(u).remind_at, minute) && athletesOf(u).length)
  if (due.length) {
    const ids = due.flatMap(athletesOf)
    const weights = await db(`weight_logs?select=athlete_id&athlete_id=in.${list(ids)}&logged_at=eq.${day}`)
    const readiness = await db(`readiness_logs?select=athlete_id&athlete_id=in.${list(ids)}&logged_date=eq.${day}`)
    const meals = await db(`meal_logs?select=athlete_id,date,meal&athlete_id=in.${list(ids)}&date=gte.${addCalendarDays(day, -7)}&date=lte.${day}&limit=5000`)
    // Påmindelsen gælder kun i dag: den må ikke nå en telefon efter midnat.
    const untilMidnight = Math.max(60, (1440 - minute) * 60)
    for (const user of due) {
      const mine = athletesOf(user)
      const message = reminderMessage({ today: day, minute,
        weightDone: weights.some(r => mine.includes(r.athlete_id)), readinessDone: readiness.some(r => mine.includes(r.athlete_id)),
        mealDays: mealDaysOf(meals.filter(r => mine.includes(r.athlete_id))) })
      if (!message) continue
      // Rækken skrives før afsendelsen: to samtidige kørsler kan ikke begge sende.
      if (!(await claim([{ user_id: user, kind: 'reminder', ref: day }]))?.length) continue
      result.reminders++
      await deliver(user, message, untilMidnight, () => unclaim(user, 'reminder', [day]))
    }
  }

  // Coachsvar: nye, ulæste beskeder fra coachen de seneste 30 minutter, efter telefonen blev tilmeldt.
  const since = new Date(now.getTime() - REPLY_WINDOW_MS).toISOString()
  const messages = await db(`messages?select=id,athlete_id,created_at&sender_role=eq.coach&read_at=is.null&created_at=gte.${since}&order=created_at.asc&limit=500`)
  if (messages.length) {
    const owners = await db(`athletes?select=id,user_id&id=in.${list(messages.map(m => m.athlete_id))}`)
    const byUser = new Map()
    for (const m of messages) {
      const user = owners.find(a => a.id === m.athlete_id)?.user_id
      if (!user || !users.includes(user) || prefs.get(user)?.replies_on === false) continue
      const first = subscriptions.filter(s => s.user_id === user).map(s => String(s.created_at)).sort()[0]
      if (first && String(m.created_at) < first) continue
      byUser.set(user, [...(byUser.get(user) ?? []), m])
    }
    for (const [user, mine] of byUser) {
      const claimed = await claim(mine.map(m => ({ user_id: user, kind: 'reply', ref: String(m.id) })))
      if (!claimed?.length) continue
      result.replies++
      await deliver(user, replyMessage(claimed.length), 86400, () => unclaim(user, 'reply', claimed.map(r => r.ref)))
    }
  }
  return result
}

// Ordre 4190: coachens push. Kun coaches med kontakten slået til (coach_push_v1.aktiv = true) og mindst én enhed.
// Nyt er atletbeskeder coachen ikke har læst, videoer der venter på feedback og check-ins med smerte på eller over
// grænsen, som coachen ikke har sat som set. Ét samlet push pr. kørsel; i stille timer sendes intet, og det nye
// venter til næste kørsel uden for dem (vinduet er 24 timer). Loggen sikrer, at intet pushes to gange.
export const COACH_WINDOW_MS = 24 * 60 * 60 * 1000
export async function runCoachSend({ db, now, send }) {
  const result = { coaches: 0, pushed: 0, sent: 0, removed: 0, failed: 0, quiet: 0 }
  const aktive = await db(`${COACH_PUSH_TABEL}?select=coach_id,aktiv,video,besked,checkin_smerte,smerte_graense,stille_fra,stille_til&aktiv=eq.true&limit=200`)
  if (!aktive.length) return result
  const enheder = newestPerEndpoint(await db(`${COACH_ENHEDER_TABEL}?select=coach_id,endpoint,p256dh,auth,created_at&coach_id=in.${list(aktive.map(c => c.coach_id))}&limit=2000`))
  const coaches = aktive.filter(c => enheder.some(e => e.coach_id === c.coach_id))
  if (!coaches.length) return result
  result.coaches = coaches.length
  const { minute } = copenhagen(now)
  const since = new Date(now.getTime() - COACH_WINDOW_MS).toISOString()
  const athletes = (await db(`athletes?select=id,coach_id,hidden&coach_id=in.${list(coaches.map(c => c.coach_id))}&limit=2000`)).filter(a => a.hidden !== true)
  const claim = rows => db(`${COACH_LOG_TABEL}?on_conflict=coach_id,kind,ref`, { method: 'POST', body: rows, prefer: 'resolution=ignore-duplicates,return=representation' })
  const unclaim = (coach, rows) => Promise.all(['besked', 'video', 'checkin'].map(kind => {
    const refs = rows.filter(r => r.kind === kind).map(r => r.ref)
    return refs.length ? db(`${COACH_LOG_TABEL}?coach_id=eq.${encodeURIComponent(coach)}&kind=eq.${kind}&ref=in.${list(refs)}`, { method: 'DELETE' }) : null
  }))
  for (const coach of coaches) {
    const valg = valgFraRaekke(coach)
    if (iStilleTimer(minute, valg.stille_fra, valg.stille_til)) { result.quiet++; continue }
    const mine = enheder.filter(e => e.coach_id === coach.coach_id)
    const ids = athletes.filter(a => a.coach_id === coach.coach_id).map(a => a.id)
    if (!ids.length) continue
    // Intet fra før den første enhed blev tilmeldt: gamle beskeder giver ikke push den dag, kontakten slås til.
    // Ordre 4242: PostgREST giver created_at som "...+00:00". Tiden lægges om til ISO med Z og kodes i URL'en,
    // ellers bliver "+" et mellemrum, og GET messages svarer 400 (sådan fik coachen aldrig et push).
    const first = mine.map(e => Date.parse(e.created_at)).filter(Number.isFinite).sort((a, b) => a - b)[0]
    const fra = first !== undefined && first > Date.parse(since) ? new Date(first).toISOString() : since
    const fraQ = encodeURIComponent(fra)
    const beskeder = valg.besked ? await db(`messages?select=id,athlete_id,created_at&sender_role=eq.athlete&read_by_coach=eq.false&created_at=gte.${fraQ}&athlete_id=in.${list(ids)}&order=created_at.asc&limit=500`) : []
    const videoer = valg.video ? await db(`video_analyses?select=id,athlete_id,created_at&status=eq.draft&source_mode=eq.athlete_submission&created_at=gte.${fraQ}&athlete_id=in.${list(ids)}&order=created_at.asc&limit=200`) : []
    const checkins = valg.checkin_smerte ? await db(`weekly_checkin_v1?select=id,athlete_id,sent_at,pain&sent_at=gte.${fraQ}&pain=gte.${valg.smerte_graense}&athlete_id=in.${list(ids)}&order=sent_at.asc&limit=200`) : []
    const markoerer = {}
    if (checkins.length) for (const m of await db(`coach_signal_actions?select=athlete_id,acknowledged_at&coach_id=eq.${encodeURIComponent(coach.coach_id)}&detector=eq.entropi2_checkin_set&athlete_id=in.${list(checkins.map(c => c.athlete_id))}`))
      if (typeof m?.acknowledged_at === 'string') markoerer[m.athlete_id] = m.acknowledged_at
    const nyt = nytTilCoach({ valg, beskeder, videoer, checkins, markoerer, fra, atletIds: ids })
    const rows = logRaekker(coach.coach_id, nyt)
    if (!rows.length) continue
    // Rækkerne skrives før afsendelsen: to samtidige kørsler kan ikke begge sende, og det samme pushes aldrig igen.
    const claimed = await claim(rows)
    if (!claimed?.length) continue
    const er = (kind, row) => claimed.some(c => c.kind === kind && String(c.ref) === String(row.id))
    const message = coachPushBesked({ beskeder: nyt.beskeder.filter(r => er('besked', r)).length, videoer: nyt.videoer.filter(r => er('video', r)).length,
      checkins: nyt.checkins.filter(r => er('checkin', r)), aabne: beskeder.length + videoer.length + nyt.checkins.length })
    if (!message) continue
    result.pushed++
    let delivered = 0, failed = 0
    for (const enhed of mine) {
      try {
        const answer = await send(enhed, JSON.stringify(message), 6 * 3600)
        if (answer.status >= 200 && answer.status < 300) { delivered++; result.sent++ }
        else if (answer.gone) {
          await db(`${COACH_ENHEDER_TABEL}?coach_id=eq.${encodeURIComponent(coach.coach_id)}&endpoint=eq.${encodeURIComponent(enhed.endpoint)}`, { method: 'DELETE' })
          result.removed++
        } else { failed++; result.failed++ }
      } catch { failed++; result.failed++ }
    }
    if (!delivered && failed) await unclaim(coach.coach_id, claimed).catch(() => {})
  }
  return result
}

// Atletens og coachens afsendelse kører hver for sig: mangler den enes tabeller, sender den anden stadig.
// Fejler begge, svarer funktionen fejl (som før pakke D).
export async function runAll({ db, now, send }) {
  const result = {}
  let atletFejl = null, coachFejl = null
  try { Object.assign(result, await runSend({ db, now, send })) } catch (error) { atletFejl = String(error?.message ?? error).slice(0, 200) }
  try { result.coach = await runCoachSend({ db, now, send }) } catch (error) { coachFejl = String(error?.message ?? error).slice(0, 200) }
  if (atletFejl) result.atletFejl = atletFejl
  if (coachFejl) result.coach = { fejl: coachFejl }
  if (atletFejl && coachFejl) throw Error(`${atletFejl}; coach: ${coachFejl}`)
  return result
}

export function createHandler({ env, fetch: http = fetch, now = () => new Date(), crypto = globalThis.crypto, sendEnabled = u8Enabled('send') }) {
  const noegler = noeglerKilde({ env, fetch: http, crypto })
  return async request => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    if (request.method !== 'POST') return json({ error: 'Kun POST' }, 405)
    const body = await request.json().catch(() => ({}))
    // Ordre 4219: appens kald laver nøglerne i Vault, hvis de mangler; cron-kaldet læser dem kun.
    if (body?.action === 'public-key') return json({ publicKey: sendEnabled ? (await noegler({ opret: true }))?.publicKey ?? null : null })
    if (body?.action !== 'send') return json({ error: 'Ukendt handling' }, 400)
    const n = await noegler()
    if (!sameSecret(request.headers.get('x-u8-cron'), n?.cronSecret)) return json({ error: 'Ikke tilladt' }, 401)
    if (!sendEnabled) return json({ off: true })
    const { publicKey, privateKey, subject } = n
    try {
      const vapid = await importVapid({ publicKey, privateKey, crypto })
      const at = now()
      const db = rest({ url: env('SUPABASE_URL'), key: env('SUPABASE_SERVICE_ROLE_KEY'), http })
      const send = (subscription, payload, ttl) => sendPush({ subscription, payload, vapid, subject, fetch: http, crypto, ttl,
        nowSeconds: Math.floor(at.getTime() / 1000) })
      return json(await runAll({ db, now: at, send }))
    } catch (error) {
      return json({ error: String(error?.message ?? error).slice(0, 200) }, 500)
    }
  }
}
