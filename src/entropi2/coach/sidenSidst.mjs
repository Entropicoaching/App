import { useEffect, useState } from 'react'
import { FOELG_OP_TABEL, FOELG_OP_KONFLIKT, harTabelKlient } from './foelgOp.mjs'

// Ordre 3921 (Marc 12. dec.: "vi skal udvikle på coach og feedback siden"): én kort linje pr. atlet med det, der er nyt siden
// coachens sidste åbning. coach_briefing_seen findes ikke i produktion, så tidspunktet gemmes i browseren pr. coach.
// Kun læsning af tabeller og kolonner, coachen allerede læser. Fejl, manglende tabel eller for mange rækker giver intet
// for den del (ingen rød fejl). Åbnes siden igen inden for GENOPEN_MIN, bliver det gamle tidspunkt stående.
export const SIDST_MAX_DAGE = 14
export const GENOPEN_MIN = 30
const PREFIX = 'entropi2:coach-sidst:'
const MAX_RAEKKER = 1000
const lager = storage => storage ?? (typeof window !== 'undefined' ? window.localStorage : null)
const raekker = result => !result || result.error || !Array.isArray(result.data) ? null : result.data
// Ordre 3980: kostdato og træningsdag sammenlignes som lokal dato, ikke UTC-dato.
const DAG = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Copenhagen' })
export const lokalDag = iso => Number.isFinite(stamp(iso)) ? DAG.format(new Date(iso)) : ''
// Ordre 4201: kort og uden appens mekanik; coachen skal kun vide, at tallet kan være for lavt.
export const AFKORTET_TEKST = 'Tallene kan være højere end vist.'
const stamp = value => typeof value === 'string' ? Date.parse(value) : NaN

// { since, seenAt } (ISO). since er tidspunktet, der tælles fra; seenAt er sidste åbning.
export function indlaesSidst(coachId, storage) {
  if (typeof coachId !== 'string' || !coachId) return null
  try {
    const data = JSON.parse(lager(storage)?.getItem(PREFIX + coachId) ?? 'null')
    return Number.isFinite(stamp(data?.since)) && Number.isFinite(stamp(data?.seenAt)) ? { since: data.since, seenAt: data.seenAt } : null
  } catch { return null }
}
export function gemSidst(coachId, value, storage) {
  if (typeof coachId !== 'string' || !coachId) return false
  try { lager(storage)?.setItem(PREFIX + coachId, JSON.stringify(value)); return true } catch { return false }
}
// Første åbning: intet at sammenligne med, så ingen linje. Ellers tælles fra forrige åbning (højst SIDST_MAX_DAGE tilbage).
export function nextSidst(old, nowIso) {
  const now = Date.parse(nowIso)
  if (!old) return { since: null, mode: 'foerste', store: { since: nowIso, seenAt: nowIso } }
  const hold = now - Date.parse(old.seenAt) < GENOPEN_MIN * 60000
  const since = hold ? old.since : old.seenAt
  const floor = new Date(now - SIDST_MAX_DAGE * 86400000).toISOString()
  return { since: since < floor ? floor : since, mode: hold ? 'genaabnet' : 'siden', store: { since, seenAt: nowIso } }
}

// Ordre 3935: én forklarende linje ved første åbning og ved genåbning inden GENOPEN_MIN. Tidspunktet bor kun i denne browser.
// Ordre 4107: med tabellen huskes tidspunktet på alle coachens enheder, og teksten siger det.
// Ordre 4201 (gennemgang K: "Første gang: herfra viser listen ..." var lang metatekst): én kort sætning om, hvad coachen ser
// og kan gøre. Hvor tidspunktet huskes (tabel eller browser), står ikke længere i teksten.
export const sidstForklaring = mode => mode === 'foerste'
  ? 'Ved dit næste besøg står det nye ud for hver atlet.'
  : mode === 'genaabnet' ? 'Nyt tælles fra dit forrige besøg. Tryk på en atlet for at se det.' : null

const TAELLERE = [
  { key: 'besked', table: 'messages', cols: 'athlete_id,created_at,sender_role', time: 'created_at', ok: row => row.sender_role === 'athlete' },
  { key: 'video', table: 'video_analyses', cols: 'athlete_id,created_at', time: 'created_at' },
  { key: 'kost', table: 'meal_logs', cols: 'athlete_id,date', time: 'date' },
  { key: 'traening', table: 'exercise_logs', cols: 'athlete_id,logged_at', time: 'logged_at', dag: true },
  { key: 'checkin', table: 'weekly_checkin_v1', cols: 'athlete_id,sent_at', time: 'sent_at' },
]

// { [athleteId]: { besked?, video?, kost?, traening?, checkin? } } med antal rækker siden since (træning: antal dage). Ét opslag pr. tabel.
export async function laesSidst(client, athleteIds, since, info) {
  const ids = Array.isArray(athleteIds) ? athleteIds.filter(id => typeof id === 'string' && id) : []
  if (!client || typeof client.from !== 'function' || !ids.length || !Number.isFinite(stamp(since))) return {}
  const out = {}
  await Promise.all(TAELLERE.map(async ({ key, table, cols, time, ok, dag }) => {
    try {
      const sinceDag = lokalDag(since)
      // Nyeste først, så loftet fjerner de ældste rækker og ikke tilfældige.
      const foer = client.from(table).select(cols).in('athlete_id', ids).gte(time, time === 'date' ? sinceDag : since)
      let data = raekker(await (typeof foer.order === 'function' ? foer.order(time, { ascending: false }) : foer).limit(MAX_RAEKKER + 1))
      if (data && data.length > MAX_RAEKKER) { if (info) info.afkortet = true; data = data.slice(0, MAX_RAEKKER) }
      const dage = new Set()
      for (const row of data ?? []) {
        // Kostlog har kun dato: tæl kun dage efter den dag, coachen sidst så.
        if (time === 'date' && String(row.date) <= sinceDag) continue
        if (ok && !ok(row)) continue
        // Træning tælles i dage, ikke sæt.
        if (dag) { const id = `${row.athlete_id}:${lokalDag(row[time])}`; if (dage.has(id)) continue; dage.add(id) }
        ;(out[row.athlete_id] ??= {})[key] = (out[row.athlete_id][key] ?? 0) + 1
      }
    } catch { /* en del, der ikke kan læses, vises ikke */ }
  }))
  return out
}

const antal = (n, en, flere) => `${n} ${n === 1 ? en : flere}`
export function sidstNote(tal) {
  if (!tal) return null
  const dele = [tal.besked && antal(tal.besked, 'besked', 'beskeder'), tal.video && antal(tal.video, 'video', 'videoer'),
    tal.kost && antal(tal.kost, 'kostlog', 'kostlog'), tal.traening && antal(tal.traening, 'træningsdag', 'træningsdage'),
    tal.checkin && antal(tal.checkin, 'check-in', 'check-in')].filter(Boolean)
  return dele.length ? `Nyt: ${dele.join(', ')}` : null
}

// Ordre 3980: sidste besøg læses og gemmes én gang pr. åbning (pr. coach), ikke igen når atletlisten ændrer sig.
const aabninger = new Map()
export const nulstilAabninger = () => { aabninger.clear(); ventende.clear() }
export function aabningFor(coachId, nowIso, storage) {
  let a = aabninger.get(coachId)
  if (!a) {
    const { since, store, mode } = nextSidst(indlaesSidst(coachId, storage), nowIso)
    gemSidst(coachId, store, storage)
    aabninger.set(coachId, a = { since, mode })
  }
  return a
}

// Ordre 4107: findes coach_foelg_op_v1, læses og gemmes "set til" dér (art 'set_til', nøgle 'sidst'), så mobil og pc tæller fra
// samme besøg; browseren er så cache. Har tabellen endnu intet, bruges browserens tidspunkt (flyttes op én gang).
// null: tabellen findes ikke eller kan ikke læses. { value }: tabellen svarer (value er null, når der intet er gemt).
export async function hentSidstDb(client, coachId) {
  if (!harTabelKlient(client) || typeof coachId !== 'string' || !coachId) return null
  try {
    const { data, error } = await client.from(FOELG_OP_TABEL).select('vaerdi').eq('coach_id', coachId).eq('art', 'set_til').eq('noegle', 'sidst')
    if (error || !Array.isArray(data)) return null
    const v = data[0]?.vaerdi
    return { value: Number.isFinite(stamp(v?.since)) && Number.isFinite(stamp(v?.seenAt)) ? { since: v.since, seenAt: v.seenAt } : null }
  } catch { return null }
}
export async function gemSidstDb(client, coachId, value) {
  try {
    const { error } = await client.from(FOELG_OP_TABEL).upsert({ coach_id: coachId, art: 'set_til', noegle: 'sidst', vaerdi: value, opdateret: new Date().toISOString() },
      { onConflict: FOELG_OP_KONFLIKT })
    return !error
  } catch { return false }
}
const ventende = new Map()
// Som aabningFor, men med tabellen, når den findes; uden tabel præcis aabningFor. Én gang pr. åbning (pr. coach).
export function aabningMedTabel(client, coachId, nowIso, storage) {
  if (aabninger.has(coachId)) return Promise.resolve(aabninger.get(coachId))
  if (!ventende.has(coachId)) ventende.set(coachId, (async () => {
    const db = await hentSidstDb(client, coachId)
    if (aabninger.has(coachId)) return aabninger.get(coachId)
    if (!db) return aabningFor(coachId, nowIso, storage)
    const { since, store, mode } = nextSidst(db.value ?? indlaesSidst(coachId, storage), nowIso)
    gemSidst(coachId, store, storage)
    await gemSidstDb(client, coachId, store)
    const a = { since, mode, tabel: true }
    aabninger.set(coachId, a)
    return a
  })().finally(() => ventende.delete(coachId)))
  return ventende.get(coachId)
}

export function useSidenSidst({ client, coachId, athleteIds }) {
  const [result, setResult] = useState(null)
  const ids = Array.isArray(athleteIds) ? [...athleteIds].sort() : []
  const key = client && coachId && ids.length ? JSON.stringify([coachId, ids]) : null
  useEffect(() => {
    setResult(null)
    if (!key) return undefined
    let active = true
    const [id, keyIds] = JSON.parse(key)
    aabningMedTabel(client, id, new Date().toISOString()).then(({ since, mode, tabel }) => {
      if (!active) return
      if (!since) { setResult({ key, set: null, mode, tabel }); return }
      const info = {}
      laesSidst(client, keyIds, since, info).then(set => { if (active) setResult({ key, set, mode, tabel, afkortet: !!info.afkortet }) }, () => {})
    }, () => {})
    return () => { active = false }
  }, [key, client])
  const ready = key && result?.key === key
  const forklaring = ready ? [sidstForklaring(result.mode), result.afkortet ? AFKORTET_TEKST : null].filter(Boolean).join(' ') || null : null
  return { set: ready ? result.set : null, forklaring }
}
