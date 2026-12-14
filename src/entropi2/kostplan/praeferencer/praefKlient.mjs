// Ordre 4191: kostønsker i appen. De seks spørgsmål, skillen entropi-kost stiller før første uge (kan lide, kan ikke
// lide, allergier, budget pr. uge, tid pr. dag, 4 eller 5 måltider), gemt pr. atlet i kost_praeferencer_v1
// (supabase/migrations/20261214120000_kost_praeferencer_4191.sql). Atleten og atletens coach læser og skriver rækken.
// Her er kun læsning, skrivning og de rene omregninger til regnemodellen (opskriftUge.mjs). Ingen navne.
import { ALLERGI_NOEGLER, ALLERGI_NAVN, norm } from '../faelles/praeferencer.mjs'

export const PRAEF_TABEL = 'kost_praeferencer_v1'
export const PRAEF_FELTER = 'athlete_id,kan_lide,ikke_lide,allergier,allergi_ord,budget_uge,tid_pr_dag,maaltider,opdateret'
const mangler = error => ['42P01', 'PGRST205', '42703'].includes(error?.code)
export const STANDARD = Object.freeze({ tidPrDag: 45, maaltider: 5, budgetUge: 10000 })

export const ordListe = tekst => [...new Set(String(tekst ?? '').split(/[,;\n]/).map(norm).filter(Boolean))].slice(0, 20)
const helTal = v => (v === null || v === undefined || v === '' ? null : Math.round(Number(v)))

// 'ja' med rækken (eller null, hvis atleten ikke har svaret), 'nej' når tabellen ikke findes (før migrationen), 'fejl'.
export async function laesPraef(client, athleteId) {
  if (typeof client?.from !== 'function' || !athleteId) return { findes: 'fejl', praef: null }
  try {
    const svar = await client.from(PRAEF_TABEL).select(PRAEF_FELTER).eq('athlete_id', athleteId).limit(1)
    if (svar?.error) return { findes: mangler(svar.error) ? 'nej' : 'fejl', praef: null }
    return { findes: 'ja', praef: Array.isArray(svar.data) && svar.data[0] ? svar.data[0] : null }
  } catch { return { findes: 'fejl', praef: null } }
}

// Svar fra skemaet til rækken. Allergier skal være besvaret (ingenAllergi eller mindst én), ellers kastes der.
export function tilRaekke(athleteId, svar) {
  const allergier = (svar?.allergier ?? []).filter(a => ALLERGI_NOEGLER.includes(a))
  const allergiOrd = ordListe(svar?.allergiOrd)
  if (!allergier.length && !allergiOrd.length && svar?.ingenAllergi !== true) throw Error('Svar på allergier først: vælg en, skriv et ord, eller sæt kryds ved "Ingen allergier eller intolerancer".')
  const tal = (v, min, max, navn) => {
    const n = helTal(v)
    if (n === null) return null
    if (!(n >= min && n <= max)) throw Error(`${navn} skal være fra ${min} til ${max}.`)
    return n
  }
  return { athlete_id: athleteId, kan_lide: ordListe(svar?.kanLide), ikke_lide: ordListe(svar?.kanIkkeLide), allergier, allergi_ord: allergiOrd,
    budget_uge: tal(svar?.budgetUge, 100, 10000, 'Budget pr. uge'), tid_pr_dag: tal(svar?.tidPrDag, 5, 300, 'Tid pr. dag'),
    maaltider: svar?.maaltider === 4 || svar?.maaltider === '4' ? 4 : svar?.maaltider === 5 || svar?.maaltider === '5' ? 5 : null }
}

// Rækken skrives som opdatering, ellers indsættes den (ingen upsert: mocken og RLS kender begge veje).
export async function gemPraef(client, athleteId, svar) {
  const raekke = tilRaekke(athleteId, svar)
  const { athlete_id, ...felter } = raekke
  const opd = await client.from(PRAEF_TABEL).update(felter).eq('athlete_id', athlete_id).select(PRAEF_FELTER)
  if (opd?.error) throw Error(opd.error.message || 'Kostønskerne blev ikke gemt.')
  if (Array.isArray(opd.data) && opd.data.length) return opd.data[0]
  const ind = await client.from(PRAEF_TABEL).insert(raekke).select(PRAEF_FELTER)
  if (ind?.error || !Array.isArray(ind.data) || !ind.data[0]) throw Error(ind?.error?.message || 'Kostønskerne blev ikke gemt.')
  return ind.data[0]
}

// Rækken som skillens præferencer til opskriftUge. personer: hvor mange budgettet dækker (voksne tæller 1, børn 0,5).
// Ubesvarede spørgsmål får skillens standard, og det står i noter, så coachen ser det.
export function praefTilSkill(raekke, { personer = 1 } = {}) {
  if (!raekke) throw Error('Atleten har ikke svaret på kostønskerne endnu.')
  const noter = []
  const del = Math.max(1, Number(personer) || 1)
  let budgetUge = STANDARD.budgetUge
  if (raekke.budget_uge) {
    budgetUge = Math.min(10000, Math.max(100, Math.round(raekke.budget_uge / del)))
    if (del > 1) noter.push(`Budgettet ${raekke.budget_uge} kr om ugen er delt på ${personer} portioner: ca. ${budgetUge} kr til denne person.`)
  } else noter.push('Intet budget svaret: ugen er lavet uden budgetgrænse.')
  const tidPrDag = raekke.tid_pr_dag ?? STANDARD.tidPrDag
  if (raekke.tid_pr_dag == null) noter.push(`Ingen tid svaret: højst ${STANDARD.tidPrDag} minutter om dagen.`)
  const maaltider = raekke.maaltider ?? STANDARD.maaltider
  if (raekke.maaltider == null) noter.push(`Antal måltider ikke svaret: ${STANDARD.maaltider} om dagen.`)
  return { praef: { kanLide: raekke.kan_lide ?? [], kanIkkeLide: raekke.ikke_lide ?? [], allergier: raekke.allergier ?? [], allergiOrd: raekke.allergi_ord ?? [],
    budgetUge, tidPrDag, maaltider }, noter }
}

// Én linje om svarene, til coachen og til kvitteringen.
export function praefTekst(raekke) {
  if (!raekke) return 'Ingen kostønsker endnu.'
  const allergi = [...(raekke.allergier ?? []).map(a => ALLERGI_NAVN[a] ?? a), ...(raekke.allergi_ord ?? [])]
  const dele = [
    `kan lide: ${(raekke.kan_lide ?? []).join(', ') || 'ikke svaret'}`,
    `kan ikke lide: ${(raekke.ikke_lide ?? []).join(', ') || 'intet'}`,
    `allergier: ${allergi.join(', ') || 'ingen'}`,
    `budget: ${raekke.budget_uge ? `${raekke.budget_uge} kr/uge` : 'ikke svaret'}`,
    `tid: ${raekke.tid_pr_dag ? `${raekke.tid_pr_dag} min/dag` : 'ikke svaret'}`,
    `måltider: ${raekke.maaltider ?? 'ikke svaret'}`,
  ]
  return dele.join(' · ')
}

// 4191: coachens overblik over egne klienters husstande (funktionen kost_husstand_v1_coach_oversigt). Mangler funktionen
// (før migrationen) eller fejler den, er svaret tomt, og forsiden er som før.
export async function laesCoachHusstande(client) {
  if (typeof client?.rpc !== 'function') return []
  try {
    const svar = await client.rpc('kost_husstand_v1_coach_oversigt', {})
    return !svar?.error && Array.isArray(svar?.data) ? svar.data : []
  } catch { return [] }
}

// Husstandene som opslag pr. atlet: { husstandId, navn, andre: [navne], antalMedlemmer, antalBoern, budgetKr }.
export function husstandOpslag(rows) {
  const ud = new Map()
  for (const r of rows ?? []) {
    if (!r?.athlete_id || !r.husstand_id) continue
    const andre = rows.filter(x => x.husstand_id === r.husstand_id && x.athlete_id !== r.athlete_id).map(x => x.navn).sort((a, b) => a.localeCompare(b, 'da'))
    ud.set(r.athlete_id, { husstandId: r.husstand_id, navn: r.navn, andre, antalMedlemmer: r.antal_medlemmer ?? andre.length + 1, antalBoern: r.antal_boern ?? 0, budgetKr: r.budget_kr ?? null })
  }
  return ud
}
export function husstandTekst(h) {
  if (!h) return null
  const andre = h.andre.length ? `med ${h.andre.join(' og ')}` : h.antalMedlemmer > 1 ? `med ${h.antalMedlemmer - 1} uden for din klientliste` : 'alene'
  const boern = h.antalBoern ? ` · ${h.antalBoern} ${h.antalBoern === 1 ? 'barn' : 'børn'}` : ''
  const budget = h.budgetKr ? ` · budget ${h.budgetKr} kr/uge` : ''
  return `Husstand ${andre}${boern}${budget}`
}
