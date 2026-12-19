// 4425 (Marc 18. dec.: "der skal være både en kontrol men også en mulighed for individuel variation på dagen alt efter hvad
// der passer i livet"). Ren model for dagens afvigelser. Coachens sendte måltider ændres aldrig: afvigelserne er en liste
// af handlinger, som lægges oven på planen, når dagen vises. Resten af dagen skaleres i gram, så dagen stadig rammer kcal
// og protein inden for 5 %, med 450 g pr. måltid og 4417's aftenvægt (de sene måltider bærer mest).
import { MAX_MAALTID_GRAM } from '../maaltidsRegler.mjs'
import { skoenCarbFat } from '../../nutrition/anslaaet.mjs'
import { iTidsraekkefoelge } from './iDag4418.mjs'
import { foer16Antal, foer16Advarsel } from './flytFrit4487.mjs'

export const HANDLINGER = ['flyt', 'byt', 'saml', 'spring', 'ude']
export const SKOEN = { lille: 'Lille', normal: 'Normal', stor: 'Stor' }
// "Spiste ude" uden vare: et skøn i forhold til det planlagte måltid. Mad ude er federe og har mindre protein end planen.
const SKOEN_FAKTOR = { lille: { kcal: 0.75, protein: 0.6 }, normal: { kcal: 1.15, protein: 0.7 }, stor: { kcal: 1.6, protein: 0.8 } }
export const TOLERANCE = 0.05
const AFTEN_MINUT = 16 * 60
const MIN_FAKTOR = 0.25, MAX_FAKTOR = 2.5
// 4442 (KONTROL 4425: "små fødevarer groteske"): en skaleret vare under 10 g rundes op til 10 g eller tages ud med tekst, aldrig "5 g".
export const MIN_GRAM = 10

const tal = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 }).format(Math.round(Number(value) || 0))
const gram5 = g => Math.max(0, Math.round(g / 5) * 5)
const per = (food, key) => Number(food?.[key + '100']) || 0
export const vaerdier = foods => (foods ?? []).reduce((s, f) => ({ kcal: s.kcal + per(f, 'kcal') * (Number(f.grams) || 0) / 100,
  protein: s.protein + per(f, 'protein') * (Number(f.grams) || 0) / 100 }), { kcal: 0, protein: 0 })
const gramI = foods => (foods ?? []).reduce((n, f) => n + (Number(f.grams) || 0), 0)
// En vare er proteinvare, når mindst 30 % af dens kcal er protein (skyr, kylling, æg); resten er energivarer.
const proteinVare = food => per(food, 'kcal') > 0 && per(food, 'protein') * 4 / per(food, 'kcal') >= 0.3

// Gyldig handling? Ukendte eller halve handlinger ignoreres, så en gammel række aldrig vælter dagen.
export function gyldig(h) {
  if (!h || !HANDLINGER.includes(h.type) || typeof h.mealId !== 'string') return false
  if (h.type === 'flyt') return Number.isInteger(h.minut) && h.minut >= 5 * 60 && h.minut <= 23 * 60 + 30
  if (h.type === 'byt') return Array.isArray(h.ret?.foods) && h.ret.foods.length > 0
  if (h.type === 'saml') return typeof h.medId === 'string' && h.medId !== h.mealId
  if (h.type === 'ude') return !!SKOEN[h.skoen] || (Number.isFinite(h.vare?.kcal) && Number.isFinite(h.vare?.protein))
  return true
}

// Dagen efter afvigelserne. meals: coachens måltider ({ id, name, foods: [{ name, grams, kcal100, protein100 }] }), kopieres.
// afvigelser: handlinger i den rækkefølge, atleten lavede dem. spist(meal): allerede logget som spist (ligger fast).
// maal: { kcal, protein } for dagen. Giver { maaltider, rest, besked, sum } hvor maaltider er i tidsrækkefølge.
// nuMinut: minutter efter midnat i dag (dansk tid); et uspist måltid, hvis tid er mere end 90 minutter passeret, regnes som
// spist efter planen og skaleres ikke (atleten har sjældent sprunget det over uden at sige det). null: ingen ligger fast.
// spistTal(meal): 4442, de tal, et spist måltid er logget med i meal_logs ({ kcal, protein }), eller null (planens tal).
export function dagMedAfvigelser(meals, afvigelser = [], { maal = null, spist = () => false, nuMinut = null, spistTal = () => null } = {}) {
  let liste = iTidsraekkefoelge(meals).map(({ meal, minut }) => {
    const erSpist = spist(meal)
    const logget = erSpist ? spistTal(meal) : null
    return { id: meal.id, name: meal.name, minut, foods: (meal.foods ?? []).map(f => ({ ...f })), status: erSpist ? 'spist' : 'aaben',
      afvigelse: null, plan: vaerdier(meal.foods), ...(logget ? { logget } : {}) }
  })
  const planFoer16 = foer16Antal(liste)
  const gyldige = (afvigelser ?? []).filter(gyldig)
  for (const h of gyldige) {
    const m = liste.find(x => x.id === h.mealId)
    if (!m || m.status === 'samlet') continue
    // 4442: et byttet eller spist ude måltid, der er logget, ligger fast med de loggede tal; afvigelsen står stadig på rækken.
    if (m.status === 'spist') {
      if (h.type === 'byt') { m.afvigelse = 'Byttet'; m.ret = h.ret.navn ?? null }
      if (h.type === 'ude') m.afvigelse = udeTekst(h)
      continue
    }
    if (h.type === 'flyt') { m.minut = h.minut; m.afvigelse = 'Flyttet' }
    if (h.type === 'byt') { m.foods = h.ret.foods.map(f => ({ ...f })); m.ret = h.ret.navn ?? null; m.afvigelse = 'Byttet'; m.plan = vaerdier(m.foods) }
    if (h.type === 'spring') { m.status = 'sprunget'; m.foods = []; m.afvigelse = 'Sprunget over' }
    if (h.type === 'ude') {
      const f = SKOEN_FAKTOR[h.skoen]
      m.status = 'ude'; m.foods = []
      m.fast = f ? { kcal: m.plan.kcal * f.kcal, protein: m.plan.protein * f.protein } : { kcal: h.vare.kcal, protein: h.vare.protein }
      m.afvigelse = udeTekst(h)
    }
    if (h.type === 'saml') {
      const med = liste.find(x => x.id === h.medId)
      if (!med || med.status !== 'aaben' || m.status !== 'aaben') continue
      m.foods = [...m.foods, ...med.foods.map(f => ({ ...f }))]
      m.plan = { kcal: m.plan.kcal + med.plan.kcal, protein: m.plan.protein + med.plan.protein }
      m.afvigelse = 'Slået sammen'
      med.status = 'samlet'; med.foods = []; med.afvigelse = 'Slået sammen'
    }
  }
  liste.sort((a, b) => a.minut - b.minut)
  if (typeof nuMinut === 'number') for (const m of liste) if (m.status === 'aaben' && m.minut < nuMinut - 90) { m.status = 'spist'; m.forbi = true }
  // 4487: en dag med kun flytninger har planens gram, kcal og protein; intet skaleres, og der er ingen besked om resten.
  const kunFlyt = gyldige.length > 0 && gyldige.every(h => h.type === 'flyt')
  const rest = maal && !kunFlyt ? rebalancer(liste, maal) : null
  const sum = dagSum(liste)
  const foer16 = gyldige.some(h => h.type === 'flyt') && foer16Antal(liste) > planFoer16 ? foer16Advarsel(liste) : null
  return { maaltider: liste, rest, sum, kunFlyt, foer16, besked: maal && !kunFlyt ? mangelBesked(sum, maal, liste) : null }
}

const udeTekst = h => SKOEN[h.skoen] ? `Spist ude (${SKOEN[h.skoen].toLowerCase()})` : `Spist ude: ${h.vare.navn ?? 'vare'}`
const fastVaerdi = m => m.status === 'ude' ? m.fast : m.status === 'spist' ? m.logget ?? vaerdier(m.foods) : { kcal: 0, protein: 0 }
export const dagSum = liste => liste.reduce((s, m) => {
  const v = m.status === 'aaben' ? vaerdier(m.foods) : fastVaerdi(m)
  return { kcal: s.kcal + v.kcal, protein: s.protein + v.protein }
}, { kcal: 0, protein: 0 })

// Skaler de åbne måltider: proteinvarer med én faktor og energivarer med en anden (2x2), så rest-kcal og rest-protein rammes.
// Så holdes 450 g pr. måltid; det der ikke kan være, flyttes til de andre åbne måltider, aftenen først. Rører kun gram.
export function rebalancer(liste, maal) {
  const aabne = liste.filter(m => m.status === 'aaben' && m.foods.length)
  const fast = liste.filter(m => m.status !== 'aaben').reduce((s, m) => {
    const v = fastVaerdi(m)
    return { kcal: s.kcal + v.kcal, protein: s.protein + v.protein }
  }, { kcal: 0, protein: 0 })
  const rest = { kcal: Math.max(0, maal.kcal - fast.kcal), protein: Math.max(0, maal.protein - fast.protein) }
  if (!aabne.length) return rest
  // Alle måltider skaleres med de samme to faktorer, så planens fordeling (4417: det meste efter kl. 16) bevares.
  // Et måltid over 450 g sættes til loftet og låses; de andre løses igen for det, der mangler.
  const orig = new Map(aabne.map(m => [m, m.foods.map(f => ({ ...f }))]))
  let frie = [...aabne]
  const laast = []
  for (let runde = 0; runde < 6 && frie.length; runde++) {
    const iLaast = laast.reduce((s, m) => { const v = vaerdier(m.foods); return { kcal: s.kcal + v.kcal, protein: s.protein + v.protein } }, { kcal: 0, protein: 0 })
    const maalet = { kcal: Math.max(0, rest.kcal - iLaast.kcal), protein: Math.max(0, rest.protein - iLaast.protein) }
    const P = { kcal: 0, protein: 0 }, E = { kcal: 0, protein: 0 }
    for (const m of frie) for (const f of orig.get(m)) {
      const del = proteinVare(f) ? P : E, g = Number(f.grams) || 0
      del.kcal += per(f, 'kcal') * g / 100; del.protein += per(f, 'protein') * g / 100
    }
    // a*P + b*E = maalet (kcal og protein). Uløselig eller negativ: én fælles faktor efter kcal.
    const det = P.kcal * E.protein - E.kcal * P.protein
    let a = null, b = null
    if (Math.abs(det) > 1e-6) {
      a = (maalet.kcal * E.protein - E.kcal * maalet.protein) / det
      b = (P.kcal * maalet.protein - maalet.kcal * P.protein) / det
    }
    if (a === null || !(a > 0) || !(b > 0)) { const s = maalet.kcal / Math.max(1, P.kcal + E.kcal); a = s; b = s }
    a = Math.min(MAX_FAKTOR, Math.max(MIN_FAKTOR, a)); b = Math.min(MAX_FAKTOR, Math.max(MIN_FAKTOR, b))
    for (const m of frie) m.foods = orig.get(m).map(f => ({ ...f, grams: gram5((Number(f.grams) || 0) * (proteinVare(f) ? a : b)) }))
    const over = frie.filter(m => gramI(m.foods) > MAX_MAALTID_GRAM)
    if (!over.length) break
    for (const m of over) {
      const s = MAX_MAALTID_GRAM / gramI(m.foods)
      m.foods = m.foods.map(f => ({ ...f, grams: Math.floor((Number(f.grams) || 0) * s / 5) * 5 }))
      laast.push(m)
    }
    frie = frie.filter(m => !laast.includes(m))
  }
  for (const m of aabne) { bundgraense(m, orig.get(m)); m.skaleret = true }
  return rest
}

// 4442: en vare, coachen selv har sat under 10 g (fx olie), beholder coachens gram. En skaleret vare under 10 g rundes op
// til 10 g; blev den 0 g, tages den ud, og navnet står i m.fjernet, så rækken kan sige det.
function bundgraense(m, plan) {
  const ud = [], fjernet = []
  m.foods.forEach((f, i) => {
    const p = Number(plan[i]?.grams) || 0, g = Number(f.grams) || 0
    if (p < MIN_GRAM) ud.push({ ...f, grams: p })
    else if (g >= MIN_GRAM) ud.push(f)
    else if (g > 0) ud.push({ ...f, grams: MIN_GRAM })
    else fjernet.push(f.name)
  })
  m.foods = ud
  if (fjernet.length) m.fjernet = fjernet
}

// 4442: rækken, et byttet eller spist ude måltid gemmes med i meal_logs. Samme navn som planmåltidet, så måltidet står som
// spist (aabneLoggedeIds) og tæller i dagens kcal, protein og dagstallet. Hele tal som meal_logs' kolonner (integer).
// Kulhydrat og fedt: varernes egne tal, når alle har dem; ellers et skøn af resten efter protein (55 % kulhydrat, 45 % fedt).
export function logPost(m, navn) {
  if (!m || typeof navn !== 'string' || !navn.trim()) return null
  let v = null
  if (m.status === 'ude' && m.fast) v = { kcal: m.fast.kcal, protein: m.fast.protein, carb: null, fat: null }
  else if (m.status === 'aaben' && m.afvigelse === 'Byttet' && m.foods.length) {
    const sum = key => m.foods.every(f => Number.isFinite(Number(f[key + '100'])) && f[key + '100'] !== null && f[key + '100'] !== undefined)
      ? m.foods.reduce((n, f) => n + Number(f[key + '100']) * (Number(f.grams) || 0) / 100, 0) : null
    v = { ...vaerdier(m.foods), carb: sum('carb'), fat: sum('fat') }
  }
  if (!v || !(v.kcal > 0)) return null
  const skoen = skoenCarbFat(v.kcal, v.protein)
  const carb = v.carb ?? skoen.carb, fat = v.fat ?? skoen.fat
  return { meal: navn.trim(), kcal: Math.round(v.kcal), protein: Math.round(v.protein), carb: Math.round(carb), fat: Math.round(fat) }
}

const inden = (v, m) => !(m > 0) || Math.abs(v - m) <= m * TOLERANCE
// Kan dagen ikke nås inden for 5 %, siges det kort med ét konkret forslag i stedet for at gætte.
export function mangelBesked(sum, maal, liste = []) {
  const okK = inden(sum.kcal, maal.kcal), okP = inden(sum.protein, maal.protein)
  if (okK && okP) return null
  const sidste = liste.filter(m => m.status === 'aaben' && m.foods.length).at(-1)
  const hvor = sidste ? (sidste.minut >= AFTEN_MINUT ? 'til aften' : 'til næste måltid') : 'i aften'
  const p = maal.protein - sum.protein, k = maal.kcal - sum.kcal
  if (!okP && p > 0) return `Du mangler ca. ${tal(Math.round(p / 5) * 5)} g protein, fx skyr ${hvor}.`
  if (!okK && k > 0) return `Du mangler ca. ${tal(Math.round(k / 50) * 50)} kcal, fx en ekstra portion ris eller brød ${hvor}.`
  if (!okK && k < 0) return `Dagen er ca. ${tal(Math.round(-k / 50) * 50)} kcal over. Resten er sat ned, så meget det giver mening.`
  return `Dagen er ca. ${tal(Math.round(-p / 5) * 5)} g protein over planen. Det er fint.`
}

// Byt: andre retter af samme måltidstype fra den sendte uges plan. Ugens indkøb er lavet af ugens retter (4419),
// så en ret fra en anden dag i ugen kan laves af det, der er købt ind. ugensMaaltider: [{ date, meal }].
export function bytMuligheder(meal, ugensMaaltider, type) {
  const navn = m => (m.foods ?? []).map(f => f.name).join(', ')
  const set = new Set([navn(meal)]), ud = []
  for (const { meal: m } of ugensMaaltider ?? []) {
    if (!m?.foods?.length || type(m.name) !== type(meal.name) || set.has(navn(m))) continue
    set.add(navn(m)); ud.push({ navn: m.foods.slice(0, 2).map(f => f.name).join(' og '), foods: m.foods.map(f => ({ ...f })) })
  }
  return ud.slice(0, 3)
}

// Coachens linje pr. uge på atletkortet: "3 dage tilpasset, 1 spist ude". rows: kost_dag_afvigelser_v1-rækker for ugen.
export function ugeLinje(rows) {
  const dage = new Set(), ude = []
  for (const r of rows ?? []) {
    const h = (r?.handlinger ?? []).filter(gyldig)
    if (!h.length) continue
    dage.add(r.dato)
    for (const x of h) if (x.type === 'ude') ude.push(x)
  }
  if (!dage.size) return null
  return `${dage.size} ${dage.size === 1 ? 'dag' : 'dage'} tilpasset${ude.length ? `, ${ude.length} spist ude` : ''}`
}

const UGEDAG = ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør']
const OPS = { flyt: 'flyttet', byt: 'byttet', saml: 'slået sammen', spring: 'sprunget over', ude: 'spist ude' }
// Detaljerne bag tryk: én linje pr. dag ("fre 18. dec.: frokost spist ude (normal), aftensmad flyttet").
export function ugeDetaljer(rows, navnFor = id => id) {
  return (rows ?? []).filter(r => (r?.handlinger ?? []).some(gyldig)).sort((a, b) => String(a.dato).localeCompare(String(b.dato))).map(r => {
    const d = new Date(`${r.dato}T12:00:00Z`)
    const dato = `${UGEDAG[d.getUTCDay()]} ${d.getUTCDate()}. ${['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'][d.getUTCMonth()]}`
    const dele = r.handlinger.filter(gyldig).map(h => `${String(h.navn ?? navnFor(h.mealId)).toLowerCase()} ${OPS[h.type]}${h.type === 'ude' && h.skoen ? ` (${h.skoen})` : ''}`)
    return `${dato}: ${dele.join(', ')}`
  })
}

// Faste mønstre til kost-skillen: samme ugedag og samme handling mindst 2 uger ud af rækkerne (fx altid ude om fredagen).
export function fasteMoenstre(rows, navnFor = id => id) {
  const t = new Map()
  for (const r of rows ?? []) for (const h of (r?.handlinger ?? []).filter(gyldig)) {
    const dag = UGEDAG[new Date(`${r.dato}T12:00:00Z`).getUTCDay()]
    const k = `${dag}|${h.type}|${String(h.navn ?? navnFor(h.mealId)).toLowerCase()}`
    t.set(k, (t.get(k) ?? new Set()).add(r.dato))
  }
  return [...t].filter(([, d]) => d.size >= 2).map(([k, d]) => { const [dag, type, maaltid] = k.split('|'); return { dag, type, maaltid, gange: d.size } })
}
