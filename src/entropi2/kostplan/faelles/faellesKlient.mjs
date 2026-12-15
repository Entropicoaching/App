// Ordre 4099: læsning og skrivning for Kost, Fælles. Kun husstandens tabeller og funktioner
// (supabase/migrations/20261213130000_kost_husstand.sql) og den eksisterende indkøbslæsning.
import { createApprovedShopping } from '../atlet/approvedShoppingController.mjs'
import { samletIndkoeb } from './faellesIndkoeb.mjs'
import { opskrift } from './faellesMaaltid.mjs'

export const FAELLES_TABEL = 'kost_husstand_medlem_v1'
// 4150: børneprofiler, fælles måltid, kryds og budget. Findes profiltabellen ikke, vises familiedelene ikke.
export const FAMILIE_TABEL = 'kost_husstand_profil_v1'
const mangler = error => ['42P01', 'PGRST205', '42703'].includes(error?.code)

// 'ja', 'nej' (tabellen findes ikke, som i produktion før migrationen) eller 'fejl'.
export async function faellesFindes(client, tabel = FAELLES_TABEL) {
  try {
    const svar = await client.from(tabel).select(tabel === FAMILIE_TABEL ? 'id' : 'athlete_id').limit(0)
    if (!svar?.error) return 'ja'
    return mangler(svar.error) ? 'nej' : 'fejl'
  } catch { return 'fejl' }
}
export const familieFindes = client => faellesFindes(client, FAMILIE_TABEL)
// Ordre 4232: er jeg i en husstand (accepteret)? Så står Fælles øverst under Kost. Fejl eller ingen tabel giver false.
export async function iHusstand(client, athleteId) {
  try {
    const svar = await client.from(FAELLES_TABEL).select('husstand_id').eq('athlete_id', athleteId).eq('status', 'accepteret').limit(1)
    return !svar?.error && Array.isArray(svar?.data) && svar.data.some(r => r.husstand_id)
  } catch { return false }
}

const liste = svar => {
  if (svar?.error || !Array.isArray(svar?.data)) throw Error('Fællesskabet kunne ikke læses.')
  return svar.data
}

const MEDLEM_FELTER = 'husstand_id,athlete_id,navn,status'
const FAMILIE_FELTER = MEDLEM_FELTER + ',kcal_maal,protein_maal,allergier,ikke_lide'

export async function laesFaelles({ client, athleteId, today, familie = false }) {
  const medlemmer = liste(await client.from(FAELLES_TABEL).select(familie ? FAMILIE_FELTER : MEDLEM_FELTER).eq('status', 'accepteret'))
  const husstand = medlemmer.find(m => m.athlete_id === athleteId)?.husstand_id ?? null
  const invitationer = liste(await client.from('kost_husstand_invitation_v1')
    .select('id,husstand_id,email,kode,status,fra_navn,udloeber').eq('status', 'aaben'))
    .filter(i => !i.udloeber || Date.parse(i.udloeber) > Date.now())
  let dagstal = []
  if (husstand) {
    const svar = await client.rpc('kost_husstand_v1_dagstal', { p_dato: today })
    dagstal = Array.isArray(svar?.data) && !svar.error ? svar.data : []
  }
  const tal = new Map(dagstal.map(d => [d.athlete_id, d]))
  return {
    husstand,
    medlemmer: medlemmer.filter(m => m.husstand_id === husstand)
      .map(m => ({ athleteId: m.athlete_id, navn: m.navn, mig: m.athlete_id === athleteId, kcal: tal.get(m.athlete_id)?.kcal ?? null, protein: tal.get(m.athlete_id)?.protein ?? null,
        kcal_maal: m.kcal_maal ?? null, protein_maal: m.protein_maal ?? null, allergier: m.allergier ?? [], ikke_lide: m.ikke_lide ?? [] }))
      .sort((a, b) => Number(b.mig) - Number(a.mig) || a.navn.localeCompare(b.navn, 'da')),
    egne: invitationer.filter(i => husstand && i.husstand_id === husstand),
    tilMig: invitationer.filter(i => i.husstand_id !== husstand),
  }
}

const kald = async (client, navn, args) => {
  const svar = await client.rpc(navn, args)
  if (svar?.error) throw Error(svar.error.message || 'Det lykkedes ikke.')
  return svar?.data
}
export const inviter = (client, email) => kald(client, 'kost_husstand_v1_inviter', { p_email: email?.trim() || null })
  .then(data => (Array.isArray(data) ? data[0] : data))
export const accepter = (client, kode) => kald(client, 'kost_husstand_v1_accepter', { p_kode: String(kode ?? '').trim().toUpperCase() })
export const afvis = (client, id) => kald(client, 'kost_husstand_v1_afvis', { p_invitation: id })
export const forlad = client => kald(client, 'kost_husstand_v1_forlad', {})

// 4150: familiens data for min husstand (RLS giver kun husstandens rækker). Måltider for perioden, kryds for ugen.
export async function laesFamilie({ client, uge, fra, til }) {
  const profiler = liste(await client.from(FAMILIE_TABEL).select('id,navn,alder,andel,kcal_maal,protein_maal,allergier,ikke_lide'))
    .sort((a, b) => a.navn.localeCompare(b.navn, 'da'))
  const maaltider = liste(await client.from('kost_husstand_maaltid_v1').select('id,dato,slot,opskrift_id,valgt_af'))
    .filter(m => (!fra || m.dato >= fra) && (!til || m.dato <= til))
  const kryds = liste(await client.from('kost_husstand_kryds_v1').select('uge,noegle,kryds,pris_kr').eq('uge', uge))
  const hus = liste(await client.from('kost_husstand_v1').select('id,budget_kr'))
  return { profiler, maaltider, kryds: Object.fromEntries(kryds.map(k => [k.noegle, { kryds: k.kryds === true, pris: k.pris_kr == null ? null : Number(k.pris_kr) }])), budget: hus[0]?.budget_kr ?? null }
}
const helTal = v => (v === null || v === undefined || v === '' ? null : Math.round(Number(v)))
export const saetBudget = (client, kr) => kald(client, 'kost_husstand_v1_saet_budget', { p_kr: helTal(kr) })
// Mål null kopierer coachens mål fra athletes (serverside).
export const saetMedlem = (client, { kcal = null, protein = null, allergier = null, ikkeLide = null } = {}) =>
  kald(client, 'kost_husstand_v1_saet_medlem', { p_kcal: helTal(kcal), p_protein: helTal(protein), p_allergier: allergier, p_ikke_lide: ikkeLide })
export const profilGem = (client, { id = null, navn, alder, andel = null, kcal = null, protein = null, allergier = [], ikkeLide = [] }) =>
  kald(client, 'kost_husstand_v1_profil_gem', { p_id: id, p_navn: navn, p_alder: helTal(alder), p_andel: andel === null || andel === '' ? null : Number(andel),
    p_kcal: helTal(kcal), p_protein: helTal(protein), p_allergier: allergier, p_ikke_lide: ikkeLide })
export const profilSlet = (client, id) => kald(client, 'kost_husstand_v1_profil_slet', { p_id: id })
// 4170: når et fælles måltid er valgt eller fjernet, får lyttere besked (samme klient), så "Indkøb fra kostplanen"
// læser igen af sig selv. Kun i hukommelsen; ingen ekstra læsning eller tabel.
const maaltidLyttere = new Set()
export function vedFaellesMaaltid(fn) { maaltidLyttere.add(fn); return () => { maaltidLyttere.delete(fn) } }
export const vaelgMaaltid = async (client, { dato, opskrift = null, slot = 'aftensmad' }) => {
  const svar = await kald(client, 'kost_husstand_v1_vaelg_maaltid', { p_dato: dato, p_opskrift: opskrift, p_slot: slot })
  for (const fn of [...maaltidLyttere]) { try { fn(client) } catch { /* listen kan stadig hentes igen med knappen */ } }
  return svar
}
export const kryds = (client, { uge, noegle, kryds: valgt, pris = null }) =>
  kald(client, 'kost_husstand_v1_kryds', { p_uge: uge, p_noegle: noegle, p_kryds: valgt === true, p_pris: pris === null || pris === '' || Number.isNaN(Number(pris)) ? null : Number(pris) })

// 4165: datoer blandt dates med fælles aftensmad i min husstand (RLS giver kun husstandens rækker).
// Kun retter, der findes i kataloget (som på den fælles liste, faellesIndkoebsPost). Findes tabellen ikke, eller fejler læsningen, er der ingen; så står eget aftensmåltid på listen som før.
export async function laesFaellesAftensmad(client, dates) {
  try {
    const svar = await client.from('kost_husstand_maaltid_v1').select('dato,slot,opskrift_id')
    if (svar?.error || !Array.isArray(svar?.data)) return []
    return [...new Set(svar.data.filter(m => (m.slot ?? 'aftensmad') === 'aftensmad' && opskrift(m.opskrift_id) && dates.includes(m.dato)).map(m => m.dato))].sort()
  } catch { return [] }
}

// Hvert medlems resten af den sendte uge med den samme læsning som "Indkøb fra kostplanen"; én ad gangen.
// ekstra: færdige poster i samme form (4150: fælles aftensmad), lægges til sidst.
// faellesDage (4165): datoer med fælles aftensmad; de dage tælles medlemmernes egne aftensmåltider ikke med.
export async function laesFaellesIndkoeb({ client, today, medlemmer, ekstra = [], faellesDage = [], isCurrent = () => true }) {
  const fundet = [], udenPlan = []
  for (const m of medlemmer) {
    const shopping = createApprovedShopping({ enabled: true, client, athleteId: m.athleteId, today, isCurrent,
      ...(faellesDage.length ? { faellesAftensmad: async valgte => faellesDage.filter(d => valgte.includes(d)) } : {}) })
    try {
      await shopping.load()
      const s = shopping.snapshot()
      if (s.phase === 'ready' && s.result?.complete) fundet.push({ athleteId: m.athleteId, navn: m.navn, result: s.result })
      else udenPlan.push({ navn: m.navn, grund: s.phase === 'no-plan' ? 'ingen sendt kostuge' : 'ugen kunne ikke læses helt' })
    } finally { shopping.dispose() }
  }
  for (const e of ekstra) if (e?.result?.complete) fundet.push(e)
  return { ...samletIndkoeb(fundet), udenPlan }
}
