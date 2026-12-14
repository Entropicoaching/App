// Ordre 2949 (Marc 4. dec.: "2 er mere langtidsholdbar"; 5. dec.: "1"): Send skriver ugens check-in til
// public.weekly_checkin_v1, én række pr. atlet og mandag. Kladden bliver på telefonen indtil Send og efter.
// Mangler tabellen (42P01/PGRST205), er formen ren kladde som før. Importen læser og skriver intet.
import { draftKey, parseWeight, validDraft } from './weeklyDraft.mjs'
import { meldCheckinSendt } from './checkinSendtSignal.mjs'

export const WEEKLY = 'weekly_checkin_v1'
const COLUMNS = 'athlete_id, week_start, sleep_hours, energy, stress, pain, comment, sent_at'

export const tableMissing = error => ['42P01', 'PGRST205'].includes(error?.code) ||
  /does not exist|could not find the table/i.test(typeof error?.message === 'string' ? error.message : '')

// Kladdens tekstfelter som tal; tomme felter som null. null, når kladden er ugyldig eller helt tom.
export function rowFromDraft(athleteId, weekStart, draft) {
  if (!draftKey(athleteId, weekStart) || !validDraft(draft)) return null
  const number = value => value === '' ? null : Number(value)
  // Ordre 4156: weekly_checkin_v1 har ingen kolonne til smertested (en ny kolonne kræver migration og Marc),
  // så stedet står først i kommentaren, som coachen allerede ser. Kun når smerten er 1 til 10.
  const where = Number(draft.pain) > 0 && typeof draft.painWhere === 'string' ? draft.painWhere.trim() : ''
  const comment = [where && `Smerte: ${where}`, draft.comment.trim() && draft.comment].filter(Boolean).join('\n') || null
  const row = { athlete_id: athleteId, week_start: weekStart, sleep_hours: number(draft.sleep),
    energy: number(draft.energy), stress: number(draft.stress), pain: number(draft.pain), comment }
  return [row.sleep_hours, row.energy, row.stress, row.pain, row.comment].some(v => v !== null) ? row : null
}

// Først UPDATE af ugens række (serveren sætter sent_at); findes den ikke, INSERT. Kommer en anden
// afsendelse først (23505), UPDATE igen. Samme mønster som saveDaily, så mocken ikke skal kende on_conflict.
// Svar: { state: 'sent', sentAt } | { state: 'missing' } | { state: 'empty' } | { state: 'error' }.
// Ordre 4156: vægten fra check-in går til weight_logs (samme tabel som Hjems vægtfelt) på vejedagen; findes
// dagens række, rettes den, så gensend og genforsøg uden net aldrig giver to rækker samme dag.
const copenhagenDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
export async function sendWeight({ client, athleteId, draft }) {
  const kg = parseWeight(draft?.weight)
  if (kg === null) return { state: 'none' }
  const today = copenhagenDay()
  const day = /^\d{4}-\d{2}-\d{2}$/.test(draft.weightDay ?? '') && draft.weightDay <= today ? draft.weightDay : today
  try {
    const found = await client.from('weight_logs').select('id').eq('athlete_id', athleteId).eq('logged_at', day).limit(1)
    if (found?.error) return { state: 'error' }
    const id = Array.isArray(found?.data) ? found.data[0]?.id : null
    const result = id
      ? await client.from('weight_logs').update({ weight: kg }).eq('id', id).select('id')
      : await client.from('weight_logs').insert({ athlete_id: athleteId, weight: kg, logged_at: day }).select('id')
    if (result?.error || (id && Array.isArray(result?.data) && result.data.length === 0)) return { state: 'error' }
    return { state: 'sent', day, kg }
  } catch { return { state: 'error' } }
}

export async function sendWeekly({ client, athleteId, weekStart, draft }) {
  const row = rowFromDraft(athleteId, weekStart, draft)
  const weight = draftKey(athleteId, weekStart) && validDraft(draft) ? parseWeight(draft.weight) : null
  if (!row && weight === null) return { state: 'empty' }
  if (!client || typeof client.from !== 'function') return { state: 'error' }
  if (!row) {
    const alone = await sendWeight({ client, athleteId, draft })
    return alone.state === 'sent' ? { state: 'sent', sentAt: new Date().toISOString(), weight: { day: alone.day, kg: alone.kg } } : { state: 'error' }
  }
  const weekly = await sendWeeklyRow(client, row)
  if (weekly.state !== 'sent' || weight === null) return weekly
  // Ugen er nået frem; fejler vægten, står Send som ikke sendt og prøves igen (ugerækken rettes da blot igen).
  const vejet = await sendWeight({ client, athleteId, draft })
  return vejet.state === 'sent' ? { ...weekly, weight: { day: vejet.day, kg: vejet.kg } } : { state: 'error' }
}

async function sendWeeklyRow(client, row) {
  const { athlete_id, week_start, ...fields } = row
  const sentAt = data => (Array.isArray(data) && data[0]?.sent_at) || new Date().toISOString()
  const update = async () => {
    const result = await client.from(WEEKLY).update(fields).eq('athlete_id', athlete_id).eq('week_start', week_start).select('sent_at')
    if (result?.error) return { state: tableMissing(result.error) ? 'missing' : 'error' }
    return Array.isArray(result?.data) && result.data.length > 0 ? { state: 'sent', sentAt: sentAt(result.data) } : { state: 'none' }
  }
  try {
    const first = await update()
    if (first.state !== 'none') return first
    const inserted = await client.from(WEEKLY).insert(row).select('sent_at')
    if (!inserted?.error) return { state: 'sent', sentAt: sentAt(inserted.data) }
    if (inserted.error.code === '23505') { const again = await update(); return again.state === 'none' ? { state: 'error' } : again }
    return { state: tableMissing(inserted.error) ? 'missing' : 'error' }
  } catch { return { state: 'error' } }
}

// Telefonens sendestatus pr. atlet og uge: { state: 'sent', at } eller { state: 'pending' }.
// "pending" betyder: kladden er gemt, men ikke nået frem; Send prøves igen ved næste åbning.
export function sendKey(athleteId, weekStart) {
  const key = draftKey(athleteId, weekStart)
  return key ? key.replace('entropi2:checkin:v1:', 'entropi2:checkin:send:v1:') : null
}
const storageFor = supplied => supplied === undefined ? globalThis.localStorage : supplied

export function loadSendStatus(athleteId, weekStart, supplied) {
  const key = sendKey(athleteId, weekStart)
  if (!key) return null
  try {
    const value = JSON.parse(storageFor(supplied).getItem(key) ?? 'null')
    if (value?.state === 'pending') return { state: 'pending' }
    if (value?.state === 'sent' && Number.isFinite(Date.parse(value.at))) return value.resend === true
      ? { state: 'sent', at: value.at, resend: true } : { state: 'sent', at: value.at }
    return null
  } catch { return null }
}

export function saveSendStatus(athleteId, weekStart, status, supplied) {
  const key = sendKey(athleteId, weekStart)
  if (!key) return false
  try {
    if (status === null) storageFor(supplied).removeItem(key)
    else storageFor(supplied).setItem(key, JSON.stringify(status))
    return true
  } catch { return false }
}

// Ordre 3198 (F10): én kø pr. atlet og uge. Et Send venter, til det forrige er færdigt, så genforsøget
// ved åbning og et manuelt Send aldrig er i luften samtidig, og en ældre version ikke kan lande sidst.
const queues = new Map()
export function sendOnce(key, task) {
  const run = (queues.get(key) ?? Promise.resolve()).catch(() => {}).then(task)
  queues.set(key, run)
  run.catch(() => {}).finally(() => { if (queues.get(key) === run) queues.delete(key) })
  return run
}

// Ordre 2974: Send med telefonens status ("pending" før, "sent" efter), delt af Hjems check-in-kort og det, der åbner selv.
// Ordre 3198: draft kan være en funktion, der læses først, når det er dette Sends tur i køen (genforsøget sender
// altså den nyeste gemte kladde); onlyIfPending springer over, hvis et andet Send allerede er nået frem.
// Ordre 3633 (3606 F6): gensend af en uge, coachen har, skriver ikke "pending" oven på "sent". Ugen står som sendt
// med mærket resend, mens det nye Send er i luften, og bliver stående, hvis det fejler; så prøves rettelsen igen ved åbning.
export function sendOgHusk({ client, athleteId, weekStart, draft, storage, onlyIfPending = false }) {
  return sendOnce(sendKey(athleteId, weekStart) ?? 'ugyldig', async () => {
    const before = loadSendStatus(athleteId, weekStart, storage)
    if (onlyIfPending && before?.state !== 'pending' && before?.resend !== true) return { state: 'skipped' }
    const current = typeof draft === 'function' ? draft() : draft
    if (!current) return { state: 'skipped' }
    const sentBefore = before?.state === 'sent' ? { state: 'sent', at: before.at } : null
    saveSendStatus(athleteId, weekStart, sentBefore ? { ...sentBefore, resend: true } : { state: 'pending' }, storage)
    const result = await sendWeekly({ client: await client().catch(() => null), athleteId, weekStart, draft: current })
    if (result.state === 'sent') saveSendStatus(athleteId, weekStart, { state: 'sent', at: result.sentAt }, storage)
    // Ordre 4199: Hjem får besked (påmindelse og vægt), uanset hvilket kort der sendte.
    if (result.state === 'sent') meldCheckinSendt({ athleteId, weekStart, weight: result.weight })
    else if (result.state === 'missing' || result.state === 'empty') saveSendStatus(athleteId, weekStart, sentBefore, storage)
    return result
  })
}

// Ordre 3198 (F32): "Slet kladde" fjerner et ventende Send, så der ikke står "Ikke sendt endnu" for en kladde,
// der ikke findes. Et Send, der er nået frem, bliver stående; rækken ligger hos coachen.
// Ordre 3633: et ventende gensend mister kun sit mærke.
export function clearPendingSend(athleteId, weekStart, storage) {
  const status = loadSendStatus(athleteId, weekStart, storage)
  if (status?.resend === true) return saveSendStatus(athleteId, weekStart, { state: 'sent', at: status.at }, storage)
  if (status?.state !== 'pending') return false
  return saveSendStatus(athleteId, weekStart, null, storage)
}

const MONTHS = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']
export function sentDate(at) {
  const date = new Date(at)
  if (!Number.isFinite(date.getTime())) return ''
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(date).split('-').map(Number)
  return `${day[2]}. ${MONTHS[day[1] - 1]}`
}

// Coachens læsning: atletens seneste uge. { state: 'ready', row } (row kan være null) | 'missing' | 'error'.
export async function readLatestWeekly({ client, athleteId }) {
  if (!client || typeof client.from !== 'function' || typeof athleteId !== 'string' || !athleteId) return { state: 'error', row: null }
  try {
    const result = await client.from(WEEKLY).select(COLUMNS).eq('athlete_id', athleteId)
      .order('week_start', { ascending: false }).limit(1)
    if (result?.error) return { state: tableMissing(result.error) ? 'missing' : 'error', row: null }
    const row = Array.isArray(result?.data) ? result.data[0] : null
    return { state: 'ready', row: row?.athlete_id === athleteId ? row : null }
  } catch { return { state: 'error', row: null } }
}

// ISO-ugenummer for mandagen, til "Uge 49".
export function isoWeek(weekStart) {
  const date = new Date(`${weekStart}T00:00:00Z`)
  if (!Number.isFinite(date.getTime())) return null
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7))
  return Math.ceil(((date - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7)
}

const decimal = value => String(value).replace('.', ',')
// "Uge 49: søvn 7,5 t, energi 4/5, stress 2/5, smerte 1/10"; ubesvarede felter udelades.
export function weeklyLine(row) {
  if (!row || typeof row.week_start !== 'string') return null
  const parts = [
    row.sleep_hours != null && `søvn ${decimal(Number(row.sleep_hours))} t`,
    row.energy != null && `energi ${row.energy}/5`,
    row.stress != null && `stress ${row.stress}/5`,
    row.pain != null && `smerte ${row.pain}/10`,
  ].filter(Boolean)
  const week = isoWeek(row.week_start)
  return `Uge ${week}: ${parts.length ? parts.join(', ') : 'kun kommentar'}`
}
