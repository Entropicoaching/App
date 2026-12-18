// Ordre 4406 (Marc 18. dec.: "Ugentlig review ét sted", derfra ét tryk til at justere og sende næste uge). Nederst i
// review-skærmen åbner "Justér næste uge" atletens næste uge i den eksisterende Program-fane med reviewet som lille
// opsummering øverst. Ved hvert hovedløft står et forslag til top set kg ud fra sidste uges RPE mod planen (RPE 1
// under plan: +2,5 kg; 1 over: −2,5 kg; ellers samme). Forslaget ændrer intet, før coachen trykker "Brug", som går
// gennem den eksisterende saveRecommendedWeight. Sendes ugen med den eksisterende send-vej (entropi2:uge-gemt), eller
// trykker coachen "Færdig", markeres reviewet som set (4404's coach_signal_actions), og forsiden åbner næste atlet.
// Konteksten ligger i modulet, så Dashboard og AthleteView ikke røres.
import { createElement as h, useEffect, useRef, useState } from 'react'
import { addCalendarDays } from '../../calendarDate.js'
import { planKg } from '../../planKg.mjs'
import { hovedloeftFamilie } from '../../exerciseProgress.js'
import { gemUgeReviewSet, MANGLER } from './ugeReview.mjs'
import { lavNaesteUgeValg } from './ugeReviewLaver4411.mjs'

export const FORSLAG_TRIN = 2.5
export const TIL_ATLETER = 'entropi2:ugereview-til-atleter'
const tal = x => typeof x === 'number' && Number.isFinite(x) ? x : null
const noegle = r => `${r.athleteId}-${r.uge.fra}`
const dato = d => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.`

// Forslagsreglen. Uden kg, RPE eller planens RPE gives intet forslag.
export function forslagKg({ kg, rpe, rpePlan } = {}) {
  if (!(tal(kg) > 0) || tal(rpe) === null || tal(rpePlan) === null) return null
  const diff = rpe - rpePlan
  const delta = diff <= -1 ? FORSLAG_TRIN : diff >= 1 ? -FORSLAG_TRIN : 0
  return { kg: Math.round((kg + delta) * 100) / 100, delta }
}

// Ét forslag pr. hovedløft i reviewet (topSets er kun hovedløft, 4404).
export function forslagTopSets(r) {
  if (!r || !Array.isArray(r.topSets)) return []
  return r.topSets.filter(l => l && l.denne !== MANGLER).map(l => {
    const f = forslagKg({ kg: l.denne.kg, rpe: l.denne.rpe, rpePlan: l.denne.rpePlan })
    return f && { key: l.key, label: l.label, fraKg: l.denne.kg, rpe: l.denne.rpe, rpePlan: l.denne.rpePlan, ...f }
  }).filter(Boolean)
}

export const naesteMandag = r => addCalendarDays(r.uge.fra, 7)
export function naesteUgeFor(weeks, r) {
  if (!r || !Array.isArray(weeks)) return null
  const m = naesteMandag(r)
  return weeks.find(w => w?.start_date === m) ?? null
}

// Øvelses-id → forslag for næste uge. Pr. hovedløft får kun den tungeste planlagte øvelse (top settet) et forslag.
export function forslagForUge(r, week) {
  const ud = {}
  const oevelser = (Array.isArray(week?.sessions) ? week.sessions : []).flatMap(s => Array.isArray(s?.exercises) ? s.exercises : [])
  for (const f of forslagTopSets(r)) {
    let valgt = null
    for (const ex of oevelser) {
      if (!ex?.id || typeof ex.name !== 'string' || hovedloeftFamilie(ex.name) !== f.key) continue
      const kg = Number(ex.recommended_weight), bedst = Number(valgt?.recommended_weight)
      if (!valgt || (Number.isFinite(kg) && (!Number.isFinite(bedst) || kg > bedst))) valgt = ex
    }
    if (valgt) ud[valgt.id] = f
  }
  return ud
}

const tegn = d => d > 0 ? `+${planKg(d)}` : d < 0 ? `−${planKg(-d)}` : 'samme'
export function opsummeringLinjer(r) {
  if (!r) return []
  const ud = []
  const c = r.checkin
  if (c?.status === 'indsendt') ud.push(`Check-in: smerte ${tal(c.smerte) === null ? 'mangler' : `${planKg(c.smerte)}/10`}${c.kommentar ? ` · "${c.kommentar}"` : ''}`)
  else ud.push('Ingen check-in.')
  if (r.pas?.tekst) ud.push(r.pas.tekst)
  const top = Array.isArray(r.topSets) ? r.topSets.filter(l => l.denne !== MANGLER) : []
  if (top.length) ud.push('Top sets: ' + top.map(l => `${l.label} ${planKg(l.denne.kg)}×${l.denne.reps}`
    + (tal(l.denne.rpe) !== null ? ` @${planKg(l.denne.rpe)}` : '') + (tal(l.denne.rpePlan) !== null ? ` (plan ${planKg(l.denne.rpePlan)})` : '')).join(' · '))
  if (r.vaegt?.status === 'ok') ud.push(`Vægt: snit ${planKg(r.vaegt.snit)} kg`)
  return ud.slice(0, 4)
}

// Konteksten fra review-skærmen til Program-fanen, og hvor forsiden skal fortsætte efter send.
let kontekst = null, fortsaet = null, version = 0
const lyttere = new Set()
const skift = () => { version += 1; for (const f of lyttere) f() }
const abonner = f => { lyttere.add(f); return () => lyttere.delete(f) }
// Uden useSyncExternalStore, så prøve-harnessernes react-stub (useState/useEffect) rækker.
export function useNaesteVersion() {
  const [v, setV] = useState(version)
  useEffect(() => {
    const f = () => setV(version)
    f()
    return abonner(f)
  }, [])
  return v
}

export function saetNaesteKontekst({ client, coachId, r, tidligere = [], skjult = [], naeste = null }) {
  kontekst = r ? { client, coachId, r, tidligere, skjult, naeste } : null
  skift()
}
export const naesteKontekst = athleteId => kontekst && athleteId && kontekst.r.athleteId === athleteId ? kontekst : null
export function rydNaesteKontekst() { kontekst = null; fortsaet = null; skift() }
export function tagFortsaet() { const f = fortsaet; fortsaet = null; return f }

// Ordre 4411: mangler næste uge, laves den én gang pr. review med den eksisterende copyWeek (samme kald som knappen
// Næste træningsuge), som selv henter ugerne og åbner den nye uge. Svar: 'laver', 'fejl' eller null (intet at lave).
// Fejler kopien, prøves den ikke igen af sig selv; knappen Næste træningsuge står stadig herunder.
export async function lavNaesteUge(k, weeks, copyWeek) {
  if (!k?.r || typeof copyWeek !== 'function' || k.lavet) return null
  if (naesteUgeFor(weeks, k.r)) return null
  const valg = lavNaesteUgeValg(weeks, k.r)
  if (!valg) return null
  k.lavet = valg.start
  try {
    const svar = await copyWeek(valg.kilde.id, 'none', { startDate: valg.start })
    if (svar === false) return 'fejl'
    return 'laver'
  } catch {
    return 'fejl'
  }
}

// Markér reviewet som set; lykkes det, går profilen tilbage til forsiden, som åbner næste atlet.
export async function afslutNaesteUge(k) {
  if (!k?.r) return false
  const ok = await gemUgeReviewSet(k.client, k.coachId, k.r.athleteId, k.r.uge.fra, k.tidligere ?? [])
  if (!ok) return false
  fortsaet = { aaben: true, aktuel: k.naeste ?? null, skjult: [...new Set([...(k.skjult ?? []), noegle(k.r)])] }
  if (kontekst === k) kontekst = null
  skift()
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event(TIL_ATLETER))
  return true
}
// Den eksisterende send-vej (ProgramTab "Send til atleten") sender entropi2:uge-gemt med atletens id.
export async function vedUgeGemt(event) {
  const k = naesteKontekst(event?.detail?.athleteId)
  return k ? afslutNaesteUge(k) : false
}

const lille = { fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.7rem' }

// Forslaget ved siden af øvelsen. Ren visning; kun "Brug" gemmer, og kun ved coachens tryk.
export function ForslagVedSiden({ ex, forslag, saveRecommendedWeight }) {
  if (!forslag || !ex?.id) return null
  const staar = Number(ex.recommended_weight) === forslag.kg
  return h('span', { 'data-ugereview-forslag': ex.id, style: { ...lille, color: '#d8b16b', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.25rem' } },
    h('span', null, `Forslag ${planKg(forslag.kg)} kg`),
    h('span', { style: { color: '#b9b4a8' } }, `(RPE ${planKg(forslag.rpe)} mod plan ${planKg(forslag.rpePlan)}, ${tegn(forslag.delta)})`),
    staar
      ? h('span', { style: { color: '#9fc59f' } }, '✓ står på forslaget')
      : h('button', { type: 'button', 'data-ugereview-forslag-brug': ex.id, 'aria-label': `Brug forslaget ${planKg(forslag.kg)} kg for ${ex.name}`,
        style: { ...lille, minHeight: 32, padding: '0.2rem 0.6rem', background: 'transparent', color: '#d8b16b', border: '1px solid rgba(216,177,107,0.6)', cursor: 'pointer' },
        onClick: () => saveRecommendedWeight(ex.id, forslag.kg) }, 'Brug'))
}

export function UgeReviewForslag4406({ ex, week, athleteId, saveRecommendedWeight }) {
  useNaesteVersion()
  const k = naesteKontekst(athleteId)
  if (!k || !week || week.start_date !== naesteMandag(k.r) || typeof saveRecommendedWeight !== 'function') return null
  return ForslagVedSiden({ ex, forslag: forslagForUge(k.r, week)[ex?.id], saveRecommendedWeight })
}

// Øverst i Program-fanen: reviewet som lille opsummering, forslagene og vejen videre. Åbner næste uge én gang.
export function UgeReviewNaesteOpsummering({ athleteId, weeks, openWeekId, setOpenWeekId, copyWeek, copyingWeek }) {
  useNaesteVersion()
  const k = naesteKontekst(athleteId)
  const week = k ? naesteUgeFor(weeks, k.r) : null
  const aabnet = useRef(null)
  const [gemmer, setGemmer] = useState(false)
  const [fejl, setFejl] = useState(null)
  const [laver, setLaver] = useState(false)
  // Ordre 4411: findes næste uge ikke, laves den straks, og forslagene står ved hovedløftene, når den er åbnet.
  const monteret = useRef(true)
  useEffect(() => { monteret.current = true; return () => { monteret.current = false } }, [])
  useEffect(() => {
    if (!k || week || copyingWeek || k.lavet || typeof copyWeek !== 'function' || !lavNaesteUgeValg(weeks, k.r)) return
    setLaver(true)
    lavNaesteUge(k, weeks, copyWeek).then(svar => {
      // Ved 'laver' står beskeden, til den nye uge er hentet og åbnet.
      if (!monteret.current || svar === 'laver') return
      setLaver(false)
      if (svar === 'fejl') setFejl('Næste uge blev ikke lavet. Prøv igen med Næste træningsuge herunder.')
    })
  }, [k, week?.id, weeks, copyingWeek])
  useEffect(() => {
    if (!week || aabnet.current === week.id || typeof setOpenWeekId !== 'function') return
    if (openWeekId === week.id) { aabnet.current = week.id; return }
    setOpenWeekId(week.id)
  }, [week?.id, openWeekId])
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined
    const f = e => { vedUgeGemt(e) }
    window.addEventListener('entropi2:uge-gemt', f)
    return () => window.removeEventListener('entropi2:uge-gemt', f)
  }, [])
  if (!k) return null
  const forslag = forslagTopSets(k.r)
  const faerdig = async () => {
    setGemmer(true); setFejl(null)
    const ok = await afslutNaesteUge(k)
    setGemmer(false)
    if (!ok) setFejl('Kunne ikke markere som set. Prøv igen.')
  }
  const knap = { ...lille, minHeight: 44, padding: '0.4rem 0.9rem', cursor: 'pointer' }
  return h('section', { 'aria-label': 'Fra ugereview', 'data-ugereview-naeste': athleteId, 'data-ugereview-naeste-uge': week?.id ?? 'mangler',
    style: { border: '1px solid rgba(216,177,107,0.45)', padding: '0.75rem 1rem', margin: '0 0 1rem', textAlign: 'left' } },
    h('div', { role: 'heading', 'aria-level': 3, style: { ...lille, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#d8b16b' } },
      `Ugereview ${dato(k.r.uge.fra)} til ${dato(k.r.uge.til)}`),
    ...opsummeringLinjer(k.r).map((l, i) => h('p', { key: i, 'data-ugereview-naeste-linje': true, style: { margin: '0.3rem 0', color: '#edeae2', fontSize: '0.85rem', overflowWrap: 'anywhere' } }, l)),
    forslag.length > 0 && h('p', { 'data-ugereview-naeste-forslag': forslag.length, style: { margin: '0.4rem 0', color: '#d9d4c8', fontSize: '0.85rem', overflowWrap: 'anywhere' } },
      `Forslag: ${forslag.map(f => `${f.label} ${planKg(f.kg)} kg (${tegn(f.delta)})`).join(' · ')}. Intet ændres, før du trykker Brug ved øvelsen.`),
    week
      ? h('p', { style: { margin: '0.4rem 0', color: '#b9b4a8', fontSize: '0.85rem' } }, `Uge ${week.week_number ?? ''} fra ${dato(week.start_date)} er åbnet herunder og ligger hos atleten. Rettelser gemmes med det samme.`)
      : laver || copyingWeek
        ? h('p', { 'data-ugereview-naeste-laver': true, role: 'status', style: { margin: '0.4rem 0', color: '#b9b4a8', fontSize: '0.85rem' } },
          `Laver uge fra ${dato(naesteMandag(k.r))} som kopi af den seneste uge …`)
        : h('p', { 'data-ugereview-naeste-mangler': true, style: { margin: '0.4rem 0', color: '#b9b4a8', fontSize: '0.85rem' } },
          `Næste uge fra ${dato(naesteMandag(k.r))} findes ikke endnu. Send den med Næste træningsuge eller Generér næste uge herunder.`),
    fejl && h('p', { role: 'alert', style: { color: '#e8a0a0', margin: '0.3rem 0' } }, fejl),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' } },
      week && h('button', { type: 'button', 'data-ugereview-naeste-faerdig': true, disabled: gemmer,
        style: { ...knap, background: '#d8b16b', color: '#1b1a17', border: 'none' }, onClick: faerdig }, gemmer ? 'Gemmer …' : 'Ugen er sendt: markér set, næste atlet'),
      h('button', { type: 'button', 'data-ugereview-naeste-luk': true, style: { ...knap, background: 'transparent', color: '#b9b4a8', border: '1px solid #414139' },
        onClick: rydNaesteKontekst }, 'Luk review')))
}
