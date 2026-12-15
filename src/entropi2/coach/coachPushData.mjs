// Ordre 4190: coachens push gennem appens egen klient. Kun egne rækker (RLS i 20261214150000_coach_push.sql).
// 'missing' betyder: tabellen findes ikke endnu (migrationen er ikke kørt). Så viser kortet, at push ikke er klar.
// u8-push kaldes først, når coachen trykker på kontakten (4025: funktionen giver 404, indtil den er udrullet).
import { tableMissing } from '../u7/dayData.mjs'
import { keyBytes, sameKey, subscriptionRow, validPublicKey } from '../u8/pushModel.mjs'
import { COACH_ENHEDER_TABEL, COACH_PUSH_TABEL, STANDARD_VALG, gyldigGraense, gyldigStilleTid, valgFraRaekke } from './coachPushRegler.mjs'

const harKlient = client => client && typeof client.from === 'function'
const knownMissing = new WeakSet()

// { status: 'missing' | 'error' | 'ready', valg, enheder: [endpoint] }
export async function laesCoachPush({ client, coachId } = {}) {
  if (!harKlient(client) || typeof coachId !== 'string' || !coachId) return { status: 'error' }
  if (knownMissing.has(client)) return { status: 'missing' }
  try {
    const raekke = await client.from(COACH_PUSH_TABEL).select('aktiv, video, besked, checkin_smerte, smerte_graense, stille_fra, stille_til').eq('coach_id', coachId).limit(1)
    if (raekke?.error) { if (tableMissing(raekke.error)) knownMissing.add(client); return { status: tableMissing(raekke.error) ? 'missing' : 'error' } }
    const enheder = await client.from(COACH_ENHEDER_TABEL).select('endpoint').eq('coach_id', coachId).limit(50)
    if (enheder?.error) { if (tableMissing(enheder.error)) knownMissing.add(client); return { status: tableMissing(enheder.error) ? 'missing' : 'error' } }
    return { status: 'ready', valg: valgFraRaekke(Array.isArray(raekke.data) ? raekke.data[0] : null),
      enheder: (Array.isArray(enheder.data) ? enheder.data : []).map(r => r?.endpoint).filter(e => typeof e === 'string') }
  } catch { return { status: 'error' } }
}

// Den offentlige VAPID-nøgle fra u8-push, eller null (ikke udrullet, ingen nøgle eller afsendelsen slukket).
export async function hentOffentligNoegle(client) {
  try {
    const answer = await client?.functions?.invoke?.('u8-push', { body: { action: 'public-key' } })
    return !answer?.error && validPublicKey(answer?.data?.publicKey) ? answer.data.publicKey : null
  } catch { return null }
}

// Hele rækken sendes (PostgREST-upsert sætter alle kolonner); ukendte værdier bliver standarden.
export async function gemCoachPushValg({ client, coachId, valg } = {}) {
  if (!harKlient(client) || typeof coachId !== 'string' || !coachId) return 'error'
  const v = valgFraRaekke(valg)
  if (!gyldigGraense(v.smerte_graense) || !gyldigStilleTid(v.stille_fra) || !gyldigStilleTid(v.stille_til)) return 'error'
  try {
    const result = await client.from(COACH_PUSH_TABEL).upsert({ coach_id: coachId, aktiv: v.aktiv, video: v.video, besked: v.besked, checkin_smerte: v.checkin_smerte,
      smerte_graense: v.smerte_graense, stille_fra: v.stille_fra, stille_til: v.stille_til, opdateret: new Date().toISOString() }, { onConflict: 'coach_id' })
    return result?.error ? 'error' : 'saved'
  } catch { return 'error' }
}

// Denne enhed tilmeldes: tilladelse, abonnement, række. 'on', 'denied', 'dismissed' eller 'error' (som atletens enablePush).
export async function tilmeldEnhed({ client, coachId, registration, notification, publicKey, userAgent } = {}) {
  if (!harKlient(client) || !validPublicKey(publicKey) || !registration?.pushManager || !notification) return 'error'
  try {
    const permission = notification.permission === 'granted' ? 'granted' : await notification.requestPermission()
    if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'dismissed'
    let subscription = await registration.pushManager.getSubscription()
    if (subscription && !sameKey(subscription.options?.applicationServerKey, publicKey)) {
      await subscription.unsubscribe()
      subscription = null
    }
    subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
    const row = subscriptionRow(subscription, userAgent)
    if (!row) return 'error'
    const first = await client.from(COACH_ENHEDER_TABEL).insert({ coach_id: coachId, ...row })
    if (!first?.error) return 'on'
    if (first.error.code !== '23505') return 'error'
    // Egen række for enheden findes: slet og indsæt, så den får nye nøgler og nyt created_at.
    const old = await client.from(COACH_ENHEDER_TABEL).delete().eq('coach_id', coachId).eq('endpoint', row.endpoint)
    if (old?.error) return 'error'
    const saved = await client.from(COACH_ENHEDER_TABEL).insert({ coach_id: coachId, ...row })
    return saved?.error ? 'error' : 'on'
  } catch { return 'error' }
}

// Slå kontakten til: enheden tilmeldes først; lykkes det, sættes aktiv = true. Fejler enheden, forbliver kontakten fra.
export async function slaaCoachPushTil({ client, coachId, registration, notification, publicKey, userAgent, valg } = {}) {
  const enhed = await tilmeldEnhed({ client, coachId, registration, notification, publicKey, userAgent })
  if (enhed !== 'on') return enhed
  const gemt = await gemCoachPushValg({ client, coachId, valg: { ...STANDARD_VALG, ...(valg ?? {}), aktiv: true } })
  return gemt === 'saved' ? 'on' : 'error'
}

// Slå kontakten fra: aktiv = false først (så funktionen sender intet mere, til alle enheder), derefter afmeldes denne enhed.
export async function slaaCoachPushFra({ client, coachId, registration, valg } = {}) {
  const gemt = await gemCoachPushValg({ client, coachId, valg: { ...STANDARD_VALG, ...(valg ?? {}), aktiv: false } })
  if (gemt !== 'saved') return 'error'
  try {
    const subscription = await registration?.pushManager?.getSubscription()
    if (subscription) {
      await client.from(COACH_ENHEDER_TABEL).delete().eq('coach_id', coachId).eq('endpoint', subscription.endpoint)
      try { await subscription.unsubscribe() } catch { /* kontakten er allerede fra i databasen */ }
    }
  } catch { /* kontakten er fra; enheden ryddes næste gang */ }
  return 'off'
}

// Ordre 4190: Fjern og Læst i appen fjerner også push-tælleren: coachens notifikationer lukkes, og appens
// ikon-tal sættes til det, der er åbent (0 rydder det). Gør intet uden service worker eller Badging API.
// Ordre 4247: notifikationerne lukkes kun, når kalderen siger luk (første åbning eller faldende tal), så en ny notifikation ikke forsvinder, når tallet stiger.
export async function rydCoachPush({ registration, navigator: nav, aabne = 0, luk = true } = {}) {
  let ryddet = 0
  if (luk) try {
    const liste = typeof registration?.getNotifications === 'function' ? await registration.getNotifications({ tag: 'coach-nyt' }) : []
    for (const n of liste) { try { n.close(); ryddet++ } catch { /* allerede lukket */ } }
  } catch { /* ingen notifikationer at lukke */ }
  try {
    if (Number.isInteger(aabne) && aabne > 0) await nav?.setAppBadge?.(aabne)
    else await nav?.clearAppBadge?.()
  } catch { /* ingen Badging API */ }
  return ryddet
}
