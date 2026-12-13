#!/usr/bin/env node
// Ordre 3940: node scripts/kostplan/opskrift-uge.mjs <uge-ind.json> --praef <praeferencer.json> --ud <ugeplan.json> [--fri <0 til 30>] [--indkoeb <indkoeb.txt>]
// Bygger kostugen af rigtige opskrifter (husstandsopskrifterne og kostugens ekstra) ud fra
// personens præferencer: allergier er et hårdt filter, "kan ikke lide" fjerner retter,
// "kan lide" vælges først, og tid pr. dag, budget pr. uge og antal måltider overholdes.
// Hver portion skaleres med husstandsplanens egen portion() til personens kcal og protein,
// og ugen kører de samme prøver som lav-uge (realisme, kontrakt, 5 %-grænsen).
// Hvert måltid bærer opskrift_id; skriv-forslag.mjs gemmer det i calculation_basis.opskrift_ids,
// fordi databasens kostplan_v1_valid_meals kun tillader name og portions på et måltid.
// Indkøbslisten bygges med husstandens bygIndkoeb (kogt/rå omregning og pakninger).
// Ingen database, nøgler eller net. Ingen navne: personen kendes kun som uuid.
// uge-ind.json: { athleteId, goal, intensity, rationale, basisAsOf, targets: { kcal, protein, as_of },
//   carb, fat, start: 'ÅÅÅÅ-MM-DD', kropsvaegt? }  (samme felter som lav-uge, uden dagtyper)
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { FOODS } from '../../src/entropi2/kostplan/foedevarer/index.mjs'
import { ALLE_OPSKRIFTER } from '../../src/entropi2/kostplan/husstand/opskrifter.mjs'
import { portion } from '../../src/entropi2/kostplan/husstand/plan.mjs'
import { bygIndkoeb, PAKNINGER } from '../../src/entropi2/kostplan/husstand/indkoeb.mjs'
import { skalerMaaltider, fordelDag } from '../../src/entropi2/kostplan/friPulje.mjs'
import { ForslagFejl, friProcent, tjekUgeplan } from './forslag.mjs'

const stop = message => { throw new ForslagFejl(message) }
const plusDage = (value, n) => new Date(Date.parse(value + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const byId = new Map(FOODS.map(f => [f.id, f]))
const norm = s => String(s ?? '').toLowerCase().normalize('NFC').trim()
// Til prøverne i skillen, der ikke har app-kilderne ved siden af.
export const ALLE_OPSKRIFTER_TIL_PROEVE = ALLE_OPSKRIFTER
export const FOEDEVARE_NAVN = foodId => byId.get(foodId).name

// Allergener: ord, der matches mod varenavn, indkøbsvare, krydderier og rettens navn.
// Bredt med vilje: et falsk ja fjerner en ret for meget, et falsk nej må aldrig ske.
export const ALLERGENER = Object.freeze({
  maelk: ['mælk', 'skyr', 'kvark', 'yoghurt', 'ost', 'smør', 'fløde', 'cremefraiche', 'parmesan', 'cottage', 'a38', 'tzatziki', 'raita', 'valle', 'kasein', 'pesto', 'dressing', 'burgerboller'],
  gluten: ['rugbrød', 'franskbrød', 'brød', 'pasta', 'tortilla', 'knækbrød', 'havre', 'müsli', 'bulgur', 'couscous', 'hvedemel', 'burgerboller', 'soja', 'worcestershire', 'bouillon', 'rasp'],
  aeg: ['æg', 'pandekage', 'mayonnaise', 'dressing', 'burgerboller'],
  fisk: ['laks', 'tun', 'makrel', 'torsk', 'fisk', 'sild', 'rødspætte', 'ansjos', 'worcestershire'],
  skaldyr: ['rejer', 'skaldyr', 'krabbe', 'hummer', 'jomfruhummer', 'muslinger', 'blæksprutte'],
  noedder: ['mandel', 'mandler', 'valnød', 'hasselnød', 'cashew', 'pistacie', 'pekan', 'nød', 'pesto', 'müsli'],
  jordnoedder: ['jordnød', 'peanut'],
  soja: ['soja', 'edamame', 'tofu'],
  sesam: ['sesam', 'hummus', 'tahin'],
  selleri: ['selleri', 'bouillon'],
  sennep: ['sennep', 'dressing'],
})
const ALLERGI_NAVN = { maelk: 'mælk', aeg: 'æg', noedder: 'nødder', jordnoedder: 'jordnødder' }
// Ord for smag, der ikke står i retterne, men i køkkenet eller varerne.
const SYNONYMER = {
  asiatisk: ['thailandsk', 'kinesisk', 'japansk', 'koreansk', 'indisk'],
  krydret: ['karry', 'chili', 'tikka', 'keema', 'garam masala'],
  svampe: ['champignon'], svamp: ['champignon'],
  fisk: ALLERGENER.fisk, kylling: ['kylling'], okse: ['okse', 'bøf'], svin: ['svin', 'skinke', 'mørbrad', 'hamburgerryg'],
  kartofler: ['kartof'], ris: ['ris kogt', 'risotto'], 'dansk mad': ['dansk'], dansk: ['dansk'],
  kokos: ['kokos'], bønner: ['bønner', 'edamame', 'kikærter'], 'mexicansk': ['mexicansk', 'tortilla', 'salsa'],
}
const ord = word => SYNONYMER[norm(word)] ?? [norm(word)]

const tekster = recipe => [recipe.name, recipe.koekken, ...recipe.krydderier,
  ...recipe.ingredients.flatMap(i => [byId.get(i.foodId).name, i.vare])].filter(Boolean).map(norm)
const rammer = (recipe, words) => {
  const t = tekster(recipe)
  return words.filter(w => t.some(s => s.includes(w)))
}

export const SLOTS = Object.freeze(['morgenmad', 'frokost', 'foer-traening', 'aftensmad', 'aftensnack'])
export const SLOT_NAVN = Object.freeze({ morgenmad: 'Morgenmad', frokost: 'Frokost', 'foer-traening': 'Før træning', aftensmad: 'Aftensmad', aftensnack: 'Aftensnack' })
const KATEGORI = { morgenmad: 'morgenmad', frokost: 'frokost', 'foer-traening': 'foer-traening', aftensmad: 'aftensmad', aftensnack: 'mellemmaaltid' }
// Andel af dagens [kcal, protein]; begge summer til 1.
const FORDELING = {
  5: { morgenmad: [0.22, 0.22], frokost: [0.25, 0.25], 'foer-traening': [0.13, 0.13], aftensmad: [0.28, 0.25], aftensnack: [0.12, 0.15] },
  4: { morgenmad: [0.25, 0.25], frokost: [0.28, 0.27], aftensmad: [0.32, 0.28], aftensnack: [0.15, 0.20] },
}
export const MAKS_GANGE = 2
const REST_MINUTTER = 3

// Vejledende priser i kr pr. pakning (eller pr. stk) i en discountbutik, dec. 2026.
// Nøglen er den samme som i PAKNINGER. Marc kan rette dem; de bruges kun til budgettet.
export const PRISER = Object.freeze({
  'Skyr naturel': 22, 'Kvark naturel': 14, 'Græsk yoghurt 2%': 30, 'Hytteost': 15, 'Mælk minimælk': 12, 'Kakaomælk': 18,
  'Proteinmælk': 15, 'Cremefraiche 9%': 10, 'Parmesan': 20, 'Ost 30+': 18, 'Smør': 22, 'Æg helt': 30, 'Skinke mager': 12,
  'Hummus': 15, 'Kyllingebryst': 75, 'Kyllingelår u/skind': 35, 'hakket kalkun': 35, 'Hakket oksekød 8%': 45, 'Bøf/oksefilet': 50,
  'Svinekød mørbrad': 55, 'Svinekam': 35, 'Laks fersk': 75, 'torsk frost': 45, 'Tun i vand': 12, 'Makrel i tomat': 10,
  'kidneybønner dåse': 8, 'hakkede tomater dåse': 6, 'Tomatpuré': 6, 'Kokosmælk': 12, 'Salsa': 15, 'Pesto': 20, 'Rugbrød': 20,
  'Franskbrød': 15, 'Tortilla wrap': 18, 'Knækbrød': 15, 'Riskager naturel': 10, 'Havregryn': 12, 'Müsli uden sukker': 25,
  'Ris kogt': 15, 'Pasta kogt': 12, 'Bulgur kogt': 12, 'Couscous kogt': 12, 'Kartofler kogte': 15, 'Rødbede kogte': 12,
  'Banan': 2.5, 'Æble': 3, 'Tomat': 12, 'Agurk': 8, 'Peberfrugt rød': 6, 'Salat iceberg': 10, 'Broccoli': 12, 'Løg': 8,
  'Gulerod': 8, 'Champignon': 12, 'spinat frisk': 15, 'spinat frost': 10, 'blåbær frost': 25, 'hindbær frost': 18,
  'grønne bønner frost': 12, 'edamame frost': 20, 'Ærter frosne': 12, 'Mandler': 25, 'Valnødder': 18, 'Sesamfrø': 10,
  'Honning': 25, 'Syltetøj': 15, 'Soja sauce': 12, 'Olivenolie': 45, 'Rapsolie': 20, 'Hvedemel': 10, 'Hakket svinekød': 30,
  'hamburgerryg': 50, 'svinekamsteaks': 45, 'oksekød i tern': 60, 'rejer frost': 35, 'kikærter dåse': 8, 'Linser kogte': 12,
  'risottoris': 25, 'burgerboller': 15, 'Dressing let': 15, 'Rødkål': 15, 'rosenkål frost': 12, 'grønkål frost': 15,
  'Hvidkål': 12, 'Porre': 6, 'Blomkål': 15, 'Søde kartofler': 25, 'Græskarkerner': 20, 'Appelsin': 3, 'Laks røget': 25,
})
const noegle = item => item.vare ?? byId.get(item.foodId).name
const krPrGram = key => {
  const pak = PAKNINGER[key], pris = PRISER[key]
  if (!pak || pris === undefined) stop(`Mangler pakning eller pris for ${key}.`)
  return pak.stk ? pris / pak.stk : pris * (pak.faktor ?? 1) / pak.g
}
const opskriftKr = recipe => recipe.ingredients.reduce((s, i) => s + i.grams * krPrGram(noegle(i)), 0)

// Præferencer. Gemmes af praeferencer.mjs i en lokal fil med atletens uuid som navn.
export const PRAEF_FELTER = Object.freeze(['kanLide', 'kanIkkeLide', 'allergier', 'allergiOrd', 'budgetUge', 'tidPrDag', 'maaltider', 'opdateret'])
export function tjekPraeferencer(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) stop('Præferencerne skal være et JSON-objekt.')
  const ukendt = Object.keys(p).filter(k => !PRAEF_FELTER.includes(k))
  if (ukendt.length) stop(`Ukendte felter i præferencerne: ${ukendt.join(', ')}.`)
  const liste = (k, krav = false) => {
    const v = p[k] ?? []
    if (!Array.isArray(v) || v.some(x => typeof x !== 'string' || !x.trim())) stop(`${k} skal være en liste af ord.`)
    if (krav && p[k] === undefined) stop(`${k} mangler. Spørg Marc (skriv [] for ingen).`)
    return v.map(norm)
  }
  const allergier = liste('allergier', true)
  const ukendteAllergier = allergier.filter(a => !ALLERGENER[a])
  if (ukendteAllergier.length) stop(`Ukendt allergi: ${ukendteAllergier.join(', ')}. Kendte: ${Object.keys(ALLERGENER).join(', ')}. Andet skrives som allergiOrd (ord, der må aldrig stå i en ret).`)
  const tal = (k, min, max) => {
    if (!(typeof p[k] === 'number' && p[k] >= min && p[k] <= max)) stop(`${k} skal være et tal fra ${min} til ${max}. Spørg Marc.`)
    return p[k]
  }
  return {
    kanLide: liste('kanLide'), kanIkkeLide: liste('kanIkkeLide'), allergier, allergiOrd: liste('allergiOrd'),
    budgetUge: tal('budgetUge', 100, 10000), tidPrDag: tal('tidPrDag', 5, 300), maaltider: tal('maaltider', 4, 5),
  }
}

// Allergiord for en person: de kendte allergeners ord plus personens egne ord.
export const allergiOrd = praef => [...praef.allergier.flatMap(a => ALLERGENER[a]), ...praef.allergiOrd]

// Kandidater pr. måltid efter filtrene. Allergi og "kan ikke lide" fjerner, "kan lide" giver point.
export function kandidater(praef, slots) {
  const forbudt = allergiOrd(praef)
  const ikke = praef.kanIkkeLide.flatMap(ord)
  return Object.fromEntries(slots.map(slot => {
    const list = ALLE_OPSKRIFTER.filter(r => r.category === KATEGORI[slot])
      .filter(r => !rammer(r, forbudt).length && !rammer(r, ikke).length)
      .map(r => ({ recipe: r, lide: praef.kanLide.filter(w => rammer(r, ord(w)).length).length, kr: opskriftKr(r) }))
    const maks = Math.ceil(7 / MAKS_GANGE)
    if (list.length < maks) stop(`${SLOT_NAVN[slot]}: kun ${list.length} retter tilbage efter allergier og "kan ikke lide" (${list.map(c => c.recipe.id).join(', ') || 'ingen'}); der skal være mindst ${maks}, så ingen ret står mere end ${MAKS_GANGE} gange. Spørg Marc, om en ret alligevel må med, eller om måltidet skal ud.`)
    return [slot, list]
  }))
}

// Vælg en ret pr. måltid pr. dag. Aftensmad laves gerne til to dage (rester), så tiden holder.
// prisVaegt skubber mod billigere retter, når budgettet ikke holder.
export function vaelgMenu(praef, slots, { prisVaegt = 0, genbrug = 0 } = {}) {
  const kand = kandidater(praef, slots)
  const brugt = new Map()
  const dage = []
  const minutter = (slot, recipe, d) => dage[d - 1]?.[slot] === recipe.id && recipe.holdbarDage >= 1 ? REST_MINUTTER : recipe.minutter
  const orden = [...slots].sort((a, b) => (b === 'aftensmad') - (a === 'aftensmad') || (b === 'frokost') - (a === 'frokost'))
  for (let d = 0; d < 7; d++) {
    const menu = {}
    let tid = 0
    orden.forEach((slot, n) => {
      const rest = orden.slice(n + 1).reduce((s, sl) => s + Math.min(...kand[sl].filter(c => (brugt.get(c.recipe.id) ?? 0) < MAKS_GANGE).map(c => minutter(sl, c.recipe, d)), Infinity), 0)
      const mulige = kand[slot].filter(c => (brugt.get(c.recipe.id) ?? 0) < MAKS_GANGE && tid + minutter(slot, c.recipe, d) + rest <= praef.tidPrDag)
      if (!mulige.length) stop(`Dag ${d + 1}, ${SLOT_NAVN[slot]}: ingen ret passer inden for ${praef.tidPrDag} minutter om dagen. Spørg Marc om mere tid eller færre måltider.`)
      const score = c => {
        const gange = brugt.get(c.recipe.id) ?? 0
        const rester = slot === 'aftensmad' && dage[d - 1]?.[slot] === c.recipe.id && gange === 1 && c.recipe.holdbarDage >= 1
        const igaar = dage[d - 1]?.[slot] === c.recipe.id && !rester
        return c.lide * 10 + (rester ? 8 : 0) - gange * 6 + (gange === 1 ? genbrug : 0) - (igaar ? 20 : 0) - prisVaegt * c.kr / 10 - minutter(slot, c.recipe, d) / 30
      }
      const valgt = [...mulige].sort((a, b) => score(b) - score(a) || a.recipe.id.localeCompare(b.recipe.id))[0]
      menu[slot] = valgt.recipe.id
      tid += minutter(slot, valgt.recipe, d)
      brugt.set(valgt.recipe.id, (brugt.get(valgt.recipe.id) ?? 0) + 1)
    })
    dage.push(menu)
  }
  return dage.map((menu, d) => ({ menu, minutter: slots.reduce((s, sl) => s + minutter(sl, ALLE_OPSKRIFTER.find(r => r.id === menu[sl]), d), 0) }))
}

// Én dag med husstandsplanens portion(): fordel kcal og protein på måltiderne, og flyt resten
// til måltider, der kan justeres, til dagen rammer målet (samme metode som husstand/plan.mjs bygDag).
export function bygDag(menu, slots, maal, fedtMin = 0) {
  const fordeling = FORDELING[slots.length]
  const opskrift = id => ALLE_OPSKRIFTER.find(r => r.id === id)
  let maaltider, total
  let bedst = null
  for (const fedtFaktor of [1, 1.5, 2, 2.5, 3, 3.5, 4]) {
    const kcalMaal = Object.fromEntries(slots.map(s => [s, maal.kcal * fordeling[s][0]]))
    const proteinMaal = Object.fromEntries(slots.map(s => [s, maal.protein * fordeling[s][1]]))
    const flyt = (targets, gap, laast) => {
      const frie = slots.filter(s => laast(s) !== (gap > 0 ? 'op' : 'ned'))
      const vaegt = frie.reduce((sum, s) => sum + targets[s], 0)
      if (!frie.length || !(vaegt > 0)) return false
      for (const s of frie) targets[s] = Math.max(5, targets[s] + gap * targets[s] / vaegt)
      return true
    }
    for (let runde = 0; runde < 15; runde++) {
      maaltider = {}
      total = { kcal: 0, protein: 0, carb: 0, fat: 0 }
      for (const s of slots) {
        maaltider[s] = portion(opskrift(menu[s]), { kcal: kcalMaal[s], protein: proteinMaal[s], fedtFaktor })
        for (const k of Object.keys(total)) total[k] += maaltider[s].totals[k]
      }
      const gap = maal.kcal - total.kcal, pgap = maal.protein - total.protein
      const kcalOk = Math.abs(gap) < maal.kcal * 0.01, proteinOk = Math.abs(pgap) <= maal.protein * 0.02
      if (kcalOk && proteinOk) break
      const a = kcalOk || flyt(kcalMaal, gap, s => maaltider[s].maettet)
      const b = proteinOk || flyt(proteinMaal, pgap, s => maaltider[s].proteinLaast)
      if (!a && !b) break
    }
    // Ligger fedtet under gulvet, eller er proteinet for højt i forhold til energien, øges fedtvaren.
    const afv = Math.max(Math.abs(total.kcal - maal.kcal) / maal.kcal, Math.abs(total.protein - maal.protein) / maal.protein)
    if (!bedst || (total.fat >= fedtMin) > (bedst.total.fat >= fedtMin) || ((total.fat >= fedtMin) === (bedst.total.fat >= fedtMin) && afv < bedst.afv)) bedst = { maaltider, total, afv }
    if (total.fat >= fedtMin && afv <= 0.02) break
  }
  ;({ maaltider, total } = bedst)
  const problemer = slots.flatMap(s => maaltider[s].problemer.map(p => `${SLOT_NAVN[s]} (${menu[s]}): ${p}`))
  return { maaltider, total, problemer }
}

const navnPaa = foodId => byId.get(foodId).name

function skalerDag(meals, fri) {
  const skal = meals.map((m, j) => ({ id: 'm' + j, name: m.name, foods: m.portions.map(p => {
    const n = byId.get(p.foodId).nutrientsPer100g
    return { id: p.foodId, name: navnPaa(p.foodId), grams: p.grams, kcal100: n.energyKcal, protein100: n.proteinG }
  }) }))
  const skaleret = skalerMaaltider(skal, fri).meals
  const sum = (list, key) => Math.round(list.reduce((s, m) => s + m.foods.reduce((t, f) => t + f[key] * f.grams / 100, 0), 0))
  return { meals: skaleret, dag: { kcal: sum(skal, 'kcal100'), protein: sum(skal, 'protein100') }, base: { kcal: sum(skaleret, 'kcal100'), protein: sum(skaleret, 'protein100') } }
}

// Prisen på ugens indkøb: hele pakninger, men basisvarer (olie, honning, mel) kun den brugte del.
export function indkoebPris(rows) {
  return rows.reduce((s, r) => s + (r.basis ? r.koebGram / PAKNINGER[r.key].g * PRISER[r.key] : r.antal * PRISER[r.key]), 0)
}

export function opskriftUge(ind, praefInput, { fri = 0 } = {}) {
  const { start, carb, fat, kropsvaegt, dagtyper, ...felter } = ind ?? {}
  if (dagtyper) stop('uge-ind til opskrift-uge har ingen dagtyper; retterne vælges ud fra præferencerne.')
  if (!(carb >= 0) || !(fat >= 0)) stop('carb og fat skal være tal i gram.')
  const praef = tjekPraeferencer(praefInput)
  const slots = praef.maaltider === 4 ? SLOTS.filter(s => s !== 'foer-traening') : [...SLOTS]
  const maal = { kcal: felter.targets?.kcal, protein: felter.targets?.protein }
  if (!(maal.kcal > 0) || !(maal.protein > 0)) stop('targets skal have kcal og protein fra athletes.')
  const fedtMin = kropsvaegt > 0 ? 0.5 * kropsvaegt : 0
  let forsoeg
  // Holder budgettet ikke, vælges billigere retter, og retter bruges to gange (færre pakninger).
  for (const vaegt of [{}, { prisVaegt: 1, genbrug: 8 }, { prisVaegt: 3, genbrug: 14 }, { prisVaegt: 10, genbrug: 14 }, { prisVaegt: 30, genbrug: 20 }]) {
    const menu = vaelgMenu(praef, slots, vaegt)
    const bygget = menu.map((d, i) => ({ date: plusDage(start, i), ...d, dag: bygDag(d.menu, slots, maal, fedtMin) }))
    const problemer = bygget.flatMap(d => d.dag.problemer.map(p => `${d.date}: ${p}`))
    if (problemer.length) stop(`Realismeprøven afviser: ${problemer.join(' ')}`)
    const indkoeb = bygIndkoeb(bygget.map(d => ({ personer: { p: { maaltider: Object.fromEntries(SLOTS.map(s =>
      [s, d.dag.maaltider[s] ?? { recipeId: '', items: [] }])) } } })))
    const dette = { bygget, indkoeb, kr: indkoebPris(indkoeb) }
    if (!forsoeg || forsoeg.kr > praef.budgetUge || dette.kr <= praef.budgetUge) forsoeg = !forsoeg || dette.kr <= praef.budgetUge || dette.kr < forsoeg.kr ? dette : forsoeg
    if (forsoeg.kr <= praef.budgetUge) break
  }
  const { bygget, indkoeb, kr } = forsoeg
  if (kr > praef.budgetUge) stop(`Budgettet holder ikke: billigste uge med præferencerne koster ca. ${Math.round(kr)} kr mod ${praef.budgetUge} kr. Spørg Marc om budgettet eller om billigere retter må med.`)
  const days = bygget.map(d => ({ date: d.date, meals: slots.map(s => ({ name: SLOT_NAVN[s], opskrift_id: d.menu[s],
    portions: d.dag.maaltider[s].items.map(i => ({ foodId: i.foodId, grams: i.grams })) })) }))
  const ugeplan = { ...felter, days }
  const tjekket = tjekUgeplan(ugeplan)

  // Sikkerhedsnet: ingen vare i ugen må ramme et allergiord, uanset hvordan retten blev valgt.
  const forbudt = allergiOrd(praef)
  for (const d of bygget) for (const s of slots) {
    const hit = rammer(ALLE_OPSKRIFTER.find(r => r.id === d.menu[s]), forbudt)
    if (hit.length) stop(`${d.date}, ${SLOT_NAVN[s]}: ${d.menu[s]} rammer allergien (${hit.join(', ')}). Ugen laves ikke.`)
  }

  const pct = friProcent(fri)
  // Indkøbslisten følger de gram, atleten får (fri pulje), ikke basens gram.
  const skaleretDage = pct ? days.map(d => skalerDag(d.meals, pct)) : null
  const indkoebVist = pct ? bygIndkoeb(bygget.map((d, i) => ({ personer: { p: { maaltider: Object.fromEntries(SLOTS.map(s => {
    const j = slots.indexOf(s), m = d.dag.maaltider[s]
    return [s, m ? { ...m, items: m.items.map((it, k) => ({ ...it, grams: skaleretDage[i].meals[j].foods[k].grams })) } : { recipeId: '', items: [] }]
  })) } } }))) : indkoeb
  const linjer = []
  const brug = new Map()
  bygget.forEach((d, i) => {
    const t = tjekket.days[i]
    const s = pct ? skaleretDage[i] : null
    linjer.push(pct
      ? `${d.date}: basen ${s.base.kcal} kcal, ${s.base.protein} g protein; hele dagen ${s.dag.kcal} kcal, ${s.dag.protein} g protein (fri pulje ${pct} %, ${fordelDag({ kcal: s.dag.kcal, protein: s.dag.protein }, pct).friKcal} kcal); madlavning ca. ${d.minutter} min`
      : `${d.date}: ${Math.round(t.kcal)} kcal, ${Math.round(t.protein)} g protein; madlavning ca. ${d.minutter} min`)
    slots.forEach((slot, j) => {
      const r = ALLE_OPSKRIFTER.find(x => x.id === d.menu[slot])
      const m = d.dag.maaltider[slot]
      const varer = m.items.map((it, k) => `${it.name} ${it.grams} g${pct ? `, atleten får ${s.meals[j].foods[k].grams} g` : ''}`).join('; ')
      const rest = i > 0 && bygget[i - 1].menu[slot] === r.id && r.holdbarDage >= 1
      linjer.push(`  ${SLOT_NAVN[slot]}: ${r.name} [${r.id}]${rest ? ' (rester fra i går)' : ''}: ${varer}`)
      if (!brug.has(r.id)) brug.set(r.id, { r, gange: 0, foerste: { date: d.date, items: m.items } })
      brug.get(r.id).gange++
    })
  })
  linjer.push('', 'Opskrifter (gram til én portion som første gang i ugen; senere portioner står under dagene)')
  for (const { r, gange, foerste } of brug.values()) {
    linjer.push(`- ${r.name} [${r.id}]: ${r.minutter} min, ${gange} ${gange === 1 ? 'portion' : 'portioner'} i ugen${r.holdbarDage ? `, holder ${r.holdbarDage} ${r.holdbarDage === 1 ? 'dag' : 'dage'} i køleskab` : ''}`)
    linjer.push(`  Ingredienser (${foerste.date}): ${foerste.items.map(it => `${it.name} ${it.grams} g`).join(', ')}${r.krydderier.length ? `; krydderier: ${r.krydderier.join(', ')}` : ''}`)
    r.steps.forEach((step, n) => linjer.push(`  ${n + 1}. ${step}`))
  }
  const indkoebTekst = indkoebTekstAf(indkoebVist, `mod budget ${praef.budgetUge} kr `)
  const opsummering = `Præferencer: ${praef.maaltider} måltider, højst ${praef.tidPrDag} min om dagen (mest ${Math.max(...bygget.map(d => d.minutter))} min), budget ${praef.budgetUge} kr (ca. ${Math.round(indkoebPris(indkoebVist))} kr), allergier: ${praef.allergier.map(a => ALLERGI_NAVN[a] ?? a).concat(praef.allergiOrd).join(', ') || 'ingen'}, ${brug.size} forskellige retter, ingen mere end ${Math.max(...[...brug.values()].map(b => b.gange))} gange.`
  return { ugeplan, tekst: [opsummering, ...linjer].join('\n'), indkoeb: indkoebVist, indkoebTekst, kr, praef }
}

function indkoebTekstAf(rows, budget = '', overskrift = 'Indkøbsliste (pakninger i Netto eller Dagli\'Brugsen, vejledende priser)') {
  const ud = [overskrift]
  let afdeling = null
  for (const row of rows) {
    if (row.afdeling !== afdeling) { afdeling = row.afdeling; ud.push(afdeling) }
    const kr2 = row.basis ? row.koebGram / PAKNINGER[row.key].g * PRISER[row.key] : row.antal * PRISER[row.key]
    ud.push(`  ${row.antal} ${row.enhed} ${row.tekst} (planen bruger ${Math.round(row.behovGram)} g${row.koebGram !== row.behovGram ? `, købes ${Math.round(row.koebGram)} g` : ''}) ca. ${Math.round(kr2)} kr`)
  }
  ud.push(`I alt ca. ${Math.round(indkoebPris(rows))} kr ${budget}(basisvarer regnet med den brugte del).`)
  return ud.join('\n')
}

// Én samlet indkøbsliste for flere personer: [{ ugeplan, fri }], gram som hver atlet får.
const SLOT_FRA_NAVN = Object.fromEntries(Object.entries(SLOT_NAVN).map(([k, v]) => [v, k]))
export function samletIndkoeb(personer) {
  if (!Array.isArray(personer) || personer.length < 1) stop('Giv mindst én ugeplan med niveau.')
  const dage = []
  personer.forEach(({ ugeplan, fri = 0 }, n) => {
    const pct = friProcent(fri)
    for (const d of ugeplan?.days ?? []) {
      const skal = pct ? skalerDag(d.meals, pct) : null
      const maaltider = Object.fromEntries(SLOTS.map(s => [s, { recipeId: '', items: [] }]))
      d.meals.forEach((m, j) => {
        const slot = SLOT_FRA_NAVN[m.name]
        const r = ALLE_OPSKRIFTER.find(x => x.id === m.opskrift_id)
        if (!slot || !r) stop(`${d.date} ${m.name}: ikke et opskriftsmåltid fra opskrift-uge.mjs (opskrift_id mangler).`)
        maaltider[slot] = { recipeId: r.id, items: m.portions.map((p, k) => {
          const vare = r.ingredients.find(x => x.foodId === p.foodId)?.vare
          return { foodId: p.foodId, name: navnPaa(p.foodId), grams: skal ? skal.meals[j].foods[k].grams : p.grams, ...(vare ? { vare } : {}) }
        }) }
      })
      dage.push({ personer: { ['p' + n]: { maaltider } } })
    }
  })
  const rows = bygIndkoeb(dage)
  return { indkoeb: rows, kr: indkoebPris(rows), tekst: indkoebTekstAf(rows, '', `Samlet indkøbsliste for ${personer.length} ${personer.length === 1 ? 'person' : 'personer'} (pakninger i Netto eller Dagli'Brugsen, vejledende priser)`) }
}

async function main(argv) {
  const flag = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined }
  if (argv[0] === 'samlet') {
    const i = argv.indexOf('--indkoeb')
    const rest = argv.slice(1).filter((_, n) => i < 0 || (n + 1 !== i && n + 1 !== i + 1))
    if (rest.length < 2 || rest.length % 2) stop('Brug: node opskrift-uge.mjs samlet <ugeplan-1.json> <fri-1> <ugeplan-2.json> <fri-2> [--indkoeb <samlet.txt>]')
    const personer = []
    for (let n = 0; n < rest.length; n += 2) personer.push({ ugeplan: JSON.parse(readFileSync(rest[n], 'utf8')), fri: rest[n + 1] })
    const { tekst } = samletIndkoeb(personer)
    if (flag('--indkoeb')) writeFileSync(flag('--indkoeb'), tekst + '\n')
    process.stdout.write(tekst + '\n')
    return
  }
  const values = new Set(['--ud', '--praef', '--fri', '--indkoeb'].map(n => argv.indexOf(n) + 1).filter(i => i > 0))
  const file = argv.find((arg, i) => !arg.startsWith('--') && !values.has(i))
  const ud = flag('--ud'), praefFil = flag('--praef')
  if (!file || !ud || !praefFil) stop('Brug: node opskrift-uge.mjs <uge-ind.json> --praef <praeferencer.json> --ud <ugeplan.json> [--fri <0 til 30>] [--indkoeb <indkoeb.txt>]')
  const fri = argv.includes('--fri') ? friProcent(flag('--fri')) : 0
  const read = path => JSON.parse(readFileSync(path, 'utf8'))
  const { ugeplan, tekst, indkoebTekst } = opskriftUge(read(file), read(praefFil), { fri })
  writeFileSync(ud, JSON.stringify(ugeplan, null, 1))
  if (flag('--indkoeb')) writeFileSync(flag('--indkoeb'), indkoebTekst + '\n')
  process.stdout.write(tekst + '\n\n' + indkoebTekst + '\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`Stop: ${error.message}\n`)
    process.exitCode = 1
  })
}
