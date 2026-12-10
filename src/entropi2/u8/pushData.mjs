import { tableMissing } from '../u7/dayData.mjs'
import { DEFAULT_TIME, keyBytes, sameKey, subscriptionRow, validPublicKey, validTime } from './pushModel.mjs'

// U8 del 2: push-opsætningen gennem appens egen klient. Kun egne rækker (RLS i pakke D).
// 'missing' betyder: tabellen eller nøglen findes ikke endnu. Så skjules kortet, og appen er som U7.
const SUBSCRIPTIONS = 'push_subscriptions_v1'
const PREFERENCES = 'push_preferences_v1'

// "missing" huskes pr. klient, så forsiden ikke spørger igen hver gang den vises (som U7's tableState).
const knownMissing = new WeakSet()

export async function readPushSetup({ client } = {}) {
  if (!client || typeof client.from !== 'function') return { status: 'error' }
  if (knownMissing.has(client)) return { status: 'missing' }
  const result = await readSetup(client)
  if (result.status === 'missing') knownMissing.add(client)
  return result
}

async function readSetup(client) {
  try {
    const prefs = await client.from(PREFERENCES).select('remind_at, reminders_on, replies_on').limit(1)
    if (prefs?.error) return { status: tableMissing(prefs.error) ? 'missing' : 'error' }
    const subs = await client.from(SUBSCRIPTIONS).select('endpoint').limit(50)
    if (subs?.error) return { status: tableMissing(subs.error) ? 'missing' : 'error' }
    // Den offentlige VAPID-nøgle kommer fra edge-funktionen. Ikke deployet eller uden nøgle: 'missing'.
    let publicKey = null
    try {
      const answer = await client.functions?.invoke?.('u8-push', { body: { action: 'public-key' } })
      publicKey = !answer?.error && validPublicKey(answer?.data?.publicKey) ? answer.data.publicKey : null
    } catch { publicKey = null }
    if (!publicKey) return { status: 'missing' }
    return { status: 'ready', publicKey, prefs: Array.isArray(prefs.data) ? prefs.data[0] ?? null : null,
      endpoints: (Array.isArray(subs.data) ? subs.data : []).map(row => row?.endpoint).filter(e => typeof e === 'string') }
  } catch { return { status: 'error' } }
}

// Ét tryk: tilladelse, abonnement, række og tidspunkt. Svarer 'on', 'denied', 'dismissed' eller 'error'.
// 'dismissed': spørgsmålet blev lukket uden svar ('default'); telefonen har ikke sagt nej (3637).
export async function enablePush({ client, registration, notification, publicKey, time = DEFAULT_TIME, userAgent } = {}) {
  if (!validTime(time) || !validPublicKey(publicKey) || !registration?.pushManager || !notification) return 'error'
  try {
    const permission = notification.permission === 'granted' ? 'granted' : await notification.requestPermission()
    if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'dismissed'
    let subscription = await registration.pushManager.getSubscription()
    // En gammel adresse med en anden nøgle kan ikke bruges; den erstattes.
    if (subscription && !sameKey(subscription.options?.applicationServerKey, publicKey)) {
      await subscription.unsubscribe()
      subscription = null
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
    const row = subscriptionRow(subscription, userAgent)
    if (!row) return 'error'
    if (!(await saveSubscription(client, row))) return 'error'
    // replies_on sendes ikke med: første gang giver kolonnens default true, og ved genaktivering
    // beholder atleten sit eget valg om svar.
    const prefs = await client.from(PREFERENCES).upsert({ remind_at: time, reminders_on: true }, { onConflict: 'user_id' })
    if (prefs?.error) return 'error'
    return 'on'
  } catch { return 'error' }
}

// Indsæt først; den gamle række slettes aldrig, før vi ved, at den nye kan gemmes.
// Unik-konflikt (23505) betyder, at egen række for telefonen findes. Så slettes og indsættes den,
// så rækken får et nyt created_at: edge-funktionen sender kun til den nyeste tilmelding af en
// telefon, og den der sidst slog til, vinder (delt telefon). created_at kan ikke opdateres af
// authenticated. Fejler indsættelsen efter sletningen, prøves den én gang til, så rækken genskabes.
async function saveSubscription(client, row) {
  const first = await client.from(SUBSCRIPTIONS).insert(row)
  if (!first?.error) return true
  if (first.error.code !== '23505') return false
  const old = await client.from(SUBSCRIPTIONS).delete().eq('endpoint', row.endpoint)
  if (old?.error) return false
  const saved = await client.from(SUBSCRIPTIONS).insert(row)
  if (!saved?.error) return true
  await client.from(SUBSCRIPTIONS).insert(row)
  return false
}

export async function saveTime({ client, time } = {}) {
  if (!validTime(time)) return 'error'
  try {
    const result = await client.from(PREFERENCES).upsert({ remind_at: time, reminders_on: true }, { onConflict: 'user_id' })
    return result?.error ? 'error' : 'saved'
  } catch { return 'error' }
}

// Slå fra: rækken slettes først, så funktionen ikke sender mere, og derefter afmeldes telefonen.
// Er rækken slettet, er påmindelser slået fra, også hvis telefonens afmelding fejler (3637).
export async function disablePush({ client, registration } = {}) {
  try {
    const subscription = await registration?.pushManager?.getSubscription()
    if (!subscription) return 'off'
    const removed = await client.from(SUBSCRIPTIONS).delete().eq('endpoint', subscription.endpoint)
    if (removed?.error) return 'error'
    try { await subscription.unsubscribe() } catch { /* serveren sender ikke mere */ }
    return 'off'
  } catch { return 'error' }
}
