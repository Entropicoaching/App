// Ordre 4150: fælles ret, egen portion. Ingen ny regnemodel: hver voksen portion skaleres med husstandsplanens
// portion() (samme som scripts/kostplan/opskrift-uge.mjs) til personens kcal- og proteinmål gange måltidets andel af
// dagen. Et barn uden mål får en andel af grundportionen. Fælles retter undgår alle medlemmers allergener og
// "kan ikke lide" (praeferencer.mjs). Modulet har ingen lagring, ingen netkald og ingen personoplysninger.
import { ALLE_OPSKRIFTER } from '../husstand/opskrifter.mjs'
import { portion } from '../husstand/plan.mjs'
import { FOODS } from '../foedevarer/index.mjs'
import { tjekMaaltid } from '../realisme.mjs'
import { ALLERGENER, ALLERGI_NAVN, ord, norm, rammer } from './praeferencer.mjs'

// Andel af dagens [kcal, protein] pr. måltid ved fem måltider (samme FORDELING som opskrift-uge).
export const FORDELING = Object.freeze({
  morgenmad: [0.22, 0.22], frokost: [0.25, 0.25], 'foer-traening': [0.13, 0.13], aftensmad: [0.28, 0.25], aftensnack: [0.12, 0.15],
})
export const SLOT_NAVN = Object.freeze({ morgenmad: 'Morgenmad', frokost: 'Frokost', 'foer-traening': 'Før træning', aftensmad: 'Aftensmad', aftensnack: 'Aftensnack' })
const KATEGORI = { morgenmad: 'morgenmad', frokost: 'frokost', 'foer-traening': 'foer-traening', aftensmad: 'aftensmad', aftensnack: 'mellemmaaltid' }

const byId = new Map(FOODS.map(f => [f.id, f]))
const rund = grams => (grams < 20 ? Math.max(1, Math.round(grams)) : Math.round(grams / 5) * 5)
const tal = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)

export const opskrift = id => ALLE_OPSKRIFTER.find(r => r.id === id) ?? null
export const opskrifter = slot => ALLE_OPSKRIFTER.filter(r => r.category === KATEGORI[slot])

// person: { key, navn, kcal_maal?, protein_maal?, andel?, barn? }. Mål går forud for andel.
// Returnerer { key, navn, items: [{ foodId, name, grams }], totals, kilde: 'maal' | 'andel' | 'grund' }.
export function personPortion(recipe, person, slot = 'aftensmad') {
  if (!recipe || !FORDELING[slot]) throw new TypeError('Opskrift eller plads mangler')
  const kcal = tal(person?.kcal_maal), protein = tal(person?.protein_maal)
  if (kcal && protein) {
    const del = portion(recipe, { kcal: kcal * FORDELING[slot][0], protein: protein * FORDELING[slot][1] })
    return { key: person.key, navn: person.navn, items: del.items.map(({ foodId, name, grams }) => ({ foodId, name, grams })), totals: del.totals, kilde: 'maal' }
  }
  const andel = tal(person?.andel) ?? 1
  const items = recipe.ingredients.map(i => ({ foodId: i.foodId, name: byId.get(i.foodId)?.name ?? i.foodId, grams: rund(i.grams * andel) }))
  const check = tjekMaaltid({ items: items.map(({ foodId, grams }) => ({ foodId, grams })) })
  return { key: person.key, navn: person.navn, items, totals: check.beregnet, kilde: tal(person?.andel) ? 'andel' : 'grund' }
}

// Alle portioner plus den samlede mængde pr. vare (til indkøb og til den, der laver maden).
export function faellesPortioner(recipe, personer, slot = 'aftensmad') {
  const portioner = (personer ?? []).map(p => personPortion(recipe, p, slot))
  const sum = new Map()
  for (const p of portioner) for (const i of p.items) sum.set(i.foodId, { foodId: i.foodId, name: i.name, grams: (sum.get(i.foodId)?.grams ?? 0) + i.grams })
  return { portioner, samlet: [...sum.values()] }
}

// Ord, en person vil undgå: de valgte allergeners ord (hårdt) og egne "kan ikke lide".
const allergiOrd = person => (person?.allergier ?? []).filter(a => ALLERGENER[a]).flatMap(a => ALLERGENER[a])
const ikkeLideOrd = person => (person?.ikke_lide ?? []).flatMap(ord)

// Grunde til at en ret ikke passer husstanden: [{ navn, slags: 'allergi' | 'ikke_lide', ord }].
export function fravalg(recipe, personer) {
  const ud = []
  for (const p of personer ?? []) {
    const a = rammer(recipe, allergiOrd(p))
    if (a.length) ud.push({ navn: p.navn, slags: 'allergi', ord: [...new Set(a)] })
    const i = rammer(recipe, ikkeLideOrd(p))
    if (i.length) ud.push({ navn: p.navn, slags: 'ikke_lide', ord: [...new Set(i)] })
  }
  return ud
}

// Retter til en plads: dem, der passer alle, og dem, der er fravalgt med grund.
export function kandidater(personer, slot = 'aftensmad') {
  const ok = [], fravalgt = []
  for (const r of opskrifter(slot)) {
    const grunde = fravalg(r, personer)
    if (grunde.length) fravalgt.push({ recipe: r, grunde })
    else ok.push(r)
  }
  return { ok, fravalgt }
}

export const grundTekst = g => `${g.navn}: ${g.slags === 'allergi' ? 'allergi' : 'kan ikke lide'} (${g.ord.join(', ')})`
export const allergiTekst = noegler => (noegler ?? []).map(n => ALLERGI_NAVN[n] ?? n).join(', ')
export const ordListe = tekst => [...new Set(String(tekst ?? '').split(/[,;\n]/).map(norm).filter(Boolean))].slice(0, 20)

// Medlemmer (4099) og børneprofiler (4150) som personer til portioner og filtre.
export function personer(medlemmer, profiler) {
  return [
    ...(medlemmer ?? []).map(m => ({ key: m.athleteId, navn: m.navn, kcal_maal: m.kcal_maal ?? null, protein_maal: m.protein_maal ?? null, andel: null, allergier: m.allergier ?? [], ikke_lide: m.ikke_lide ?? [], barn: false })),
    ...(profiler ?? []).map(p => ({ key: p.id, navn: p.navn, kcal_maal: p.kcal_maal ?? null, protein_maal: p.protein_maal ?? null, andel: p.andel == null ? null : Number(p.andel), allergier: p.allergier ?? [], ikke_lide: p.ikke_lide ?? [], barn: true, alder: p.alder })),
  ]
}

// Mandagen i ugen for en dato (ÅÅÅÅ-MM-DD), til afkrydsningens uge.
export function ugeMandag(dato) {
  const d = new Date(dato + 'T00:00:00Z')
  if (Number.isNaN(d.getTime())) throw new TypeError('Ugyldig dato')
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}
export const plusDage = (dato, n) => new Date(Date.parse(dato + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
// 4364: afkrydsningens uge. Søndag handler familien til den nye uge, så søndagens kryds hører til mandagen efter
// og står der stadig mandag (før: mandag fik en ny uge, og søndagens kryds forsvandt).
export const listeUge = today => ugeMandag(plusDage(today, 1))
const UGEDAG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag']
export const dagTekst = (dato, today) => {
  const d = new Date(dato + 'T00:00:00Z')
  const navn = dato === today ? 'i dag' : dato === plusDage(today, 1) ? 'i morgen' : UGEDAG[d.getUTCDay()]
  return `${navn} ${d.getUTCDate()}.${d.getUTCMonth() + 1}.`
}

// De fælles måltider i perioden som én "person" på den fælles indkøbsliste (samme form som indkøbslæsningens result).
export function faellesIndkoebsPost(maaltider, personerListe, dates) {
  const items = new Map(), brugt = []
  for (const m of maaltider ?? []) {
    if (!dates.includes(m.dato)) continue
    const r = opskrift(m.opskrift_id)
    if (!r) continue
    brugt.push(m.dato)
    for (const i of faellesPortioner(r, personerListe, m.slot ?? 'aftensmad').samlet) {
      items.set(i.foodId, { key: i.foodId, foodId: i.foodId, names: [i.name], grams: (items.get(i.foodId)?.grams ?? 0) + i.grams })
    }
  }
  if (!brugt.length) return null
  return { athleteId: 'faelles', navn: 'Fælles aftensmad', result: { complete: true, dates: brugt.sort(), items: [...items.values()] } }
}
