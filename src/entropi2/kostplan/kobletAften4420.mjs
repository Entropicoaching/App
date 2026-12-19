import { generateCoachGrams } from './coach/gramPlan.mjs'
import { FOODS } from './foedevarer/index.mjs'
import { graenserFor } from './generator/suggestions.mjs'
import { anbefaletAntal, antalTilGenerer, hovedretVarer, maaltidsType, maaltidsTider, DAG_SLUT_KL } from './maaltidsRegler.mjs'

// Ordre 4420 (Marc 18. dec.: "backloade en del af kcal til om aftenen ... for mange måltider mellem 7-16"; bygger på 4417
// og koblingen fra 4394). To koblede atleter spiser samme aftensmad på samme tid (Aftensmad, kl. 18-19.30), men hver med
// egne gram efter egne mål, og hver med 4417's fordeling (højst 2 måltider før kl. 16, mindst 55 % efter).
// Ved stor forskel i kcal-mål får den med det store mål et ekstra aftenmåltid frem for en større frokost.
export const STOR_FORSKEL = 1.3
export const MAX_ANTAL = 6

// Antal måltider for en koblet atlet: som anbefalet (4396), men har atleten mindst 30 % mere end den koblede og ikke
// flere måltider, kommer ét mellemmåltid mere efter aftensmaden (ANTAL_NAVNE: Mellemmåltid 2 ligger kl. 20-21).
export function kobletAntal(kcal, andenKcal) {
  const egen = anbefaletAntal(kcal)
  if (!(andenKcal > 0) || kcal < andenKcal * STOR_FORSKEL) return egen
  return Math.max(egen, Math.min(MAX_ANTAL, anbefaletAntal(andenKcal) + 1))
}

const foodBy = new Map(FOODS.map(food => [food.id, food]))
const erAften = meal => maaltidsType(meal?.name) === 'aftensmad'
const gramAf = item => item.grams ?? 0
const idAf = item => item.food?.id ?? item.foodId

// Aftensmadens varer (foodId) fra en færdig plan fra Generér ({ meals: [{ name, items: [{ food, grams }] }] }).
export function aftenVarer(meals) {
  const aften = (meals ?? []).find(erAften)
  const ids = aften?.items?.map(idAf).filter(id => foodBy.has(id)) ?? []
  if (!ids.length) throw new TypeError('Den koblede plan har ingen aftensmad med kendte fødevarer.')
  return ids
}

// Skabelonen til Generér med aftensmaden låst til varerne (friske portionsgrænser som et foreslået måltid; hovedretten
// får hovedretsspændet). minGram: { foodId: gram } er den koblede atlets gram, som den med det største mål mindst får.
export function laastAftensmad(skabelon, ids, minGram = null) {
  const navne = ids.map(id => foodBy.get(id).name)
  return skabelon.map(meal => {
    if (!erAften(meal)) return meal
    const hoved = hovedretVarer(meal.name, navne)
    return { ...meal, items: ids.map((foodId, i) => {
      const g = hoved[i] ? { minGrams: Math.ceil(hoved[i].spaend.min / 5) * 5, maxGrams: Math.floor(hoved[i].spaend.max / 5) * 5 } : graenserFor(foodBy.get(foodId))
      const min = minGram?.[foodId] > 0 ? Math.min(g.maxGrams, Math.max(g.minGrams, Math.ceil(minGram[foodId] / 5) * 5)) : g.minGrams
      return { foodId, minGrams: String(min), maxGrams: String(g.maxGrams) }
    }) }
  })
}

// Samme navne og rækkefølge som Generér i PortalPlan (ANTAL_NAVNE), alle måltider tomme (forslag).
const NAVNE = ['Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad', 'Mellemmåltid 2', 'Mellemmåltid 3']
export const tomSkabelon = antal => (antal === 3 ? ['Morgenmad', 'Frokost', 'Aftensmad'] : NAVNE.slice(0, antal)).map((name, i) => ({ id: 'meal-' + i, name, items: [] }))

// 4417's fordeling for en færdig plan fra Generér: højst 2 måltider før kl. 16 og mindst 55 % af kcal efter.
export const EFTER_KL16_MIN = 0.55
export function fordelingOk(meals) {
  const tider = maaltidsTider((meals ?? []).map(m => m.name))
  const kcal = (meals ?? []).map(m => m.items.reduce((s, item) => s + (item.food?.per100g?.kcal ?? 0) * item.grams / 100, 0))
  const total = kcal.reduce((a, b) => a + b, 0)
  return total > 0 && tider.filter(t => t && t.kl < DAG_SLUT_KL).length <= 2
    && kcal.filter((k, i) => tider[i]?.kl >= DAG_SLUT_KL).reduce((a, b) => a + b, 0) / total >= EFTER_KL16_MIN
}

// Skabeloner til den anden atlets Generér, i den rækkefølge de prøves: aftensmaden låst med mindst den koblede atlets
// gram, så låst uden de gram (mindstegrammene kan tvinge kcal over i morgenmad og frokost), og til sidst med ét
// mellemmåltid mere efter aftensmaden (kun når antallet ikke er valgt). skabelonFor(antal) giver den tomme skabelon.
export function kobletKandidater(skabelonFor, antal, ids, gram, { valgtAntal = false } = {}) {
  const ud = [laastAftensmad(skabelonFor(antal), ids, gram)]
  if (gram) ud.push(laastAftensmad(skabelonFor(antal), ids, null))
  if (!valgtAntal && antal < MAX_ANTAL) ud.push(laastAftensmad(skabelonFor(antal + 1), ids, null))
  return ud
}

// personer: [{ targets: { kcal, protein, carb, fat } }, ...] (to koblede atleter). Den med det mindste mål laves først
// (eller med aftenVarer: { ids } fra en plan, der allerede findes); dens aftensmad låses for den anden, som får mindst
// samme gram af hver vare. Giver planerne i samme rækkefølge som personer: [{ meals, result, antal }].
export function genererKoblet(personer, catalog, { aftensmad = null } = {}) {
  if (!Array.isArray(personer) || personer.length !== 2) throw new TypeError('Koblet Generér kræver to atleter.')
  const kcal = personer.map(p => Number(p?.targets?.kcal))
  if (kcal.some(k => !(k > 0))) throw new TypeError('Begge koblede atleter skal have et kcal-mål.')
  const orden = kcal[0] <= kcal[1] ? [0, 1] : [1, 0]
  const ud = []
  let ids = aftensmad, gram = null
  for (const i of orden) {
    const antal = kobletAntal(kcal[i], kcal[1 - i])
    let plan = null
    for (const skabelon of ids ? kobletKandidater(tomSkabelon, antal, ids, gram) : [tomSkabelon(antal)]) {
      const ny = generateCoachGrams(skabelon, personer[i].targets, catalog, { holdAntal: true })
      plan ??= ny
      if (ny.result.status === 'matched' && fordelingOk(ny.meals)) { plan = ny; break }
    }
    if (!ids) ids = aftenVarer(plan.meals)
    gram = Object.fromEntries((plan.meals.find(erAften)?.items ?? []).map(item => [idAf(item), gramAf(item)]))
    ud[i] = { ...plan, antal: plan.meals.length }
  }
  return ud
}

// Koblingen for én atlet ud fra coachens husstandsoversigt (kost_husstand_v1_coach_oversigt, rækker med athlete_id,
// husstand_id og kcal_maal): { husstandId, andenId, kcal } for den første anden atlet i husstanden (med kcal-mål, hvis
// nogen har det), ellers null. kcal er null, når husstanden ikke kender målet; så læses atletens kcal_target (kobletKcal).
export function husKobling(rows, athleteId) {
  const egen = (rows ?? []).find(r => r?.athlete_id === athleteId && r.husstand_id)
  const andre = egen ? rows.filter(r => r?.husstand_id === egen.husstand_id && r.athlete_id && r.athlete_id !== athleteId) : []
  const anden = andre.find(r => Number(r.kcal_maal) > 0) ?? andre[0]
  return anden ? { husstandId: egen.husstand_id, andenId: anden.athlete_id, kcal: Number(anden.kcal_maal) > 0 ? Number(anden.kcal_maal) : null } : null
}

// Koblingen med kcal-mål: mangler husstandens kcal_maal, læses den koblede atlets kcal_target (coachens egne atleter).
export async function kobletKcal(client, kobling) {
  if (!kobling || kobling.kcal > 0) return kobling
  try {
    const svar = await client.from('athletes').select('id,kcal_target').eq('id', kobling.andenId).maybeSingle()
    const kcal = Number(svar?.data?.kcal_target)
    return kcal > 0 ? { ...kobling, kcal } : null
  } catch { return null }
}

// Husstandens aftensmad for en dag, gemt hos coachen (som kladden i portalModel), så den anden koblede atlet får
// samme ret: { ids, gram: { foodId: gram }, kcal }.
export const AFTEN_SCHEMA = 'kost-koblet-aften-4420'
const aftenKey = (husstandId, dato) => `${AFTEN_SCHEMA}:${encodeURIComponent(husstandId)}:${dato}`
export function laesAften(storage, husstandId, dato) {
  try {
    const v = JSON.parse(storage?.getItem(aftenKey(husstandId, dato)) ?? 'null')
    return Array.isArray(v?.ids) && v.ids.length && v.ids.every(id => foodBy.has(id)) ? v : null
  } catch { return null }
}
export function gemAften(storage, husstandId, dato, meals, kcal) {
  const aften = (meals ?? []).find(erAften)
  if (!aften?.items?.length) return null
  const v = { ids: aften.items.map(idAf), gram: Object.fromEntries(aften.items.map(item => [idAf(item), gramAf(item)])), kcal }
  try { storage?.setItem(aftenKey(husstandId, dato), JSON.stringify(v)) } catch { return null }
  return v
}

// Coachens Generér for én koblet atlet: samme antal og låste aftensmad som genererKoblet, ud fra den koblede atlets mål
// og (hvis den findes) den koblede atlets aftensmad. Uden kobling: undefined (Generér som før).
// 4431: bruges kun uden coachens valg, så aften: true (som antalTilGenerer uden valg).
export function kobletValg(kcal, kobling) {
  if (!kobling || !(Number(kobling.kcal) > 0) || !(Number(kcal) > 0)) return undefined
  return { ...antalTilGenerer(String(kobletAntal(Number(kcal), Number(kobling.kcal))), kcal), anbefal: null, aften: true }
}
