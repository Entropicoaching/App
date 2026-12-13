// Ordre 4099: læsning og skrivning for Kost, Fælles. Kun husstandens tabeller og funktioner
// (supabase/migrations/20261213130000_kost_husstand.sql) og den eksisterende indkøbslæsning.
import { createApprovedShopping } from '../atlet/approvedShoppingController.mjs'
import { samletIndkoeb } from './faellesIndkoeb.mjs'

export const FAELLES_TABEL = 'kost_husstand_medlem_v1'
const mangler = error => ['42P01', 'PGRST205'].includes(error?.code)

// 'ja', 'nej' (tabellen findes ikke, som i produktion før migrationen) eller 'fejl'.
export async function faellesFindes(client) {
  try {
    const svar = await client.from(FAELLES_TABEL).select('athlete_id').limit(0)
    if (!svar?.error) return 'ja'
    return mangler(svar.error) ? 'nej' : 'fejl'
  } catch { return 'fejl' }
}

const liste = svar => {
  if (svar?.error || !Array.isArray(svar?.data)) throw Error('Fællesskabet kunne ikke læses.')
  return svar.data
}

export async function laesFaelles({ client, athleteId, today }) {
  const medlemmer = liste(await client.from(FAELLES_TABEL).select('husstand_id,athlete_id,navn,status').eq('status', 'accepteret'))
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
      .map(m => ({ athleteId: m.athlete_id, navn: m.navn, mig: m.athlete_id === athleteId, kcal: tal.get(m.athlete_id)?.kcal ?? null, protein: tal.get(m.athlete_id)?.protein ?? null }))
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

// Hvert medlems resten af den sendte uge med den samme læsning som "Indkøb fra kostplanen"; én ad gangen.
export async function laesFaellesIndkoeb({ client, today, medlemmer, isCurrent = () => true }) {
  const fundet = [], udenPlan = []
  for (const m of medlemmer) {
    const shopping = createApprovedShopping({ enabled: true, client, athleteId: m.athleteId, today, isCurrent })
    try {
      await shopping.load()
      const s = shopping.snapshot()
      if (s.phase === 'ready' && s.result?.complete) fundet.push({ athleteId: m.athleteId, navn: m.navn, result: s.result })
      else udenPlan.push({ navn: m.navn, grund: s.phase === 'no-plan' ? 'ingen sendt kostuge' : 'ugen kunne ikke læses helt' })
    } finally { shopping.dispose() }
  }
  return { ...samletIndkoeb(fundet), udenPlan }
}
