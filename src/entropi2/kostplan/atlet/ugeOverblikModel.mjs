import { createPlanAdapter } from '../planAdapter.mjs'
import { spistPrDag } from '../spistPrDag.mjs'
import { readAthletePlan } from './dayModel.mjs'
import { dagensMaal } from '../friPulje.mjs'
import { calendarTime } from '../../../athlete/kostNumbers.mjs'
import { opskriftFor } from './MealRecipe.mjs'
import { efterSendtUge, sendtUge } from '../kunIndkoeb4419.mjs'

// 4101 (Marc 13. dec.): "det er uoverskueligt at se ugens planlagte måltider fx aftensmad i løbet af ugen i appen".
// Ugen er mandag til søndag om dagen i dag. Data kommer fra samme læsevej som dagens plan (loadActive pr. dag).
// Ren læsning: ingen skrivning, ingen ny tabel.
export const TYPER = [
  { id: 'morgen', navn: 'Morgenmad' },
  { id: 'frokost', navn: 'Frokost' },
  { id: 'aften', navn: 'Aftensmad' },
  { id: 'mellem', navn: 'Mellemmåltid' },
]

const WEEKDAYS = ['Søn', 'Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør']

export function ugeDatoer(today) {
  const time = calendarTime(today)
  if (time === null) return []
  const monday = time - ((new Date(time).getUTCDay() + 6) % 7) * 86400000
  return Array.from({ length: 7 }, (_, i) => new Date(monday + i * 86400000).toISOString().slice(0, 10))
}

export const ugedagKort = date => `${WEEKDAYS[new Date(date + 'T00:00:00Z').getUTCDay()]} ${Number(date.slice(8))}.`

// Måltidsnavne er coachens egen tekst ("Kl. 18:30 · Aftensmad"); typen læses af navnet.
export function maaltidsType(name) {
  const n = String(name ?? '').toLowerCase()
  if (n.includes('morgen')) return 'morgen'
  if (n.includes('frokost')) return 'frokost'
  if (n.includes('aften')) return 'aften'
  // Uden typeord i navnet: klokkeslættet ("Kl. 18:30"), ellers mellemmåltid.
  const kl = /^\s*kl\.?\s*(\d{1,2})[.:]\d{2}/.exec(n)
  if (kl) {
    const hour = Number(kl[1])
    if (hour >= 5 && hour < 10) return 'morgen'
    if (hour >= 11 && hour < 14) return 'frokost'
    if (hour >= 17 && hour < 22) return 'aften'
  }
  return 'mellem'
}

// Kun rettens navn: opskriftens navn; ellers måltidsnavnet uden klokkeslæt; er det kun en typebetegnelse
// (Aftensmad, Frokost), bruges de første fødevarer.
export const TYPEORD = /^(morgenmad|frokost|aftensmad|aftenmåltid|mellemmåltid|snack|måltid)\s*\d*$/i
export function rettensNavn(meal) {
  const recipe = opskriftFor(meal)
  if (recipe) return recipe.name
  const navn = String(meal.name).replace(/^\s*kl\.?\s*\d{1,2}[.:]\d{2}\s*[·\-–:]?\s*/i, '').trim()
  if (navn && !TYPEORD.test(navn)) return navn
  const varer = (meal.foods ?? []).map(food => food.name).filter(Boolean).slice(0, 2).join(' og ')
  return varer || navn || meal.name
}

// dage: [{ date, meals }] -> rækker med en liste pr. type, så flere retter af samme type bevares.
// 4205: maaltider (planens rækkefølge) og maal (planens dagsmål) til dagvisningen.
export function bygUge(dage) {
  return dage.map(({ date, meals, targets }) => {
    const celler = Object.fromEntries(TYPER.map(t => [t.id, []]))
    for (const meal of meals ?? []) celler[maaltidsType(meal.name)].push({ meal, navn: rettensNavn(meal) })
    return { date, celler, maaltider: [...(meals ?? [])], maal: targets ?? null }
  })
}

export const harMaaltider = raekker => raekker.some(r => Object.values(r.celler).some(list => list.length))

// 4176 (4173 punkt 5): kun de måltidstyper, planen har i ugen, får fane og kolonne.
export const typerI = raekker => TYPER.filter(t => raekker.some(r => r.celler[t.id]?.length))

// Aftensmad er valgt fra start, når klokken er over 14.
// 4176: har planen ikke den type, vælges den nærmeste tidligere type, planen har; ellers den første.
export function startFane(hour, ids) {
  const fane = hour >= 14 ? 'aften' : hour >= 10 ? 'frokost' : 'morgen'
  if (!ids?.length || ids.includes(fane)) return fane
  const raekkefoelge = ['morgen', 'frokost', 'aften']
  return raekkefoelge.slice(0, raekkefoelge.indexOf(fane) + 1).reverse().find(id => ids.includes(id)) ?? ids[0]
}

// 4333 (overdragelsen 14. til 15. dec.: "vejning, kcal, Ugen, indkøb skal virke hver dag"): ugens tidligere dage med log står
// som logget i Ugen. Ren: kostrækker ({ date, kcal, protein }) til Map dato -> { kcal, protein } for ugens dage før i dag.
// Et ukendt tal i en række gør dagens sum ukendt (null), ikke 0.
export function loggetPrDag(raekker, today) {
  return spistPrDag(raekker, ugeDatoer(today).filter(d => d < today))
}

// 4333: atletens egne kostrækker for ugens dage før i dag. Fejl eller et fyldt resultat giver null (intet markeres).
export async function readLogget({ client, athleteId, today, isCurrent = () => true }) {
  const dates = ugeDatoer(today).filter(d => d < today)
  if (typeof client?.from !== 'function' || !athleteId || !dates.length) return null
  const result = await client.from('meal_logs').select('date, kcal, protein').eq('athlete_id', athleteId)
    .gte('date', dates[0]).lte('date', dates[dates.length - 1]).limit(1000)
  if (!isCurrent() || !result || result.error || !Array.isArray(result.data) || result.data.length >= 1000) return null
  return loggetPrDag(result.data, today)
}

// 4333: ugens tidligere dage ændrer sig ikke, mens Kost er åben; at bladre i plandatoer og tilbage (Ugen monteres igen)
// må ikke læse kostloggen igen. Ét svar pr. klient, atlet og dag, også en fejl (så markeres intet til næste dag eller genindlæsning).
const loggetHuskes = new WeakMap()
export function readLoggetEnGang({ client, athleteId, today }) {
  if (!client || typeof client !== 'object') return readLogget({ client, athleteId, today })
  const husk = loggetHuskes.get(client) ?? new Map(), noegle = `${athleteId}|${today}`
  loggetHuskes.set(client, husk)
  if (!husk.has(noegle)) {
    husk.set(noegle, readLogget({ client, athleteId, today }).catch(() => null))
  }
  return husk.get(noegle)
}

// 4349: Ugens dag har samme kcal-mål som Kost i dag og coachen (base + fri pulje), ikke kun basen.
export const ugeDagFraPlan = (plan, date) => ({ date, meals: plan?.meals ?? [], targets: dagensMaal(plan?.targets, plan?.dagKcal) ?? null })

// Læser ugens dage. En dag uden plan eller med læsefejl er tom; fejler alle dage, er hele ugen tom.
export async function readUge({ client, athleteId, today, isCurrent = () => true }) {
  const dates = ugeDatoer(today)
  if (typeof client?.from !== 'function' || !athleteId || !dates.length) return null
  let failed = 0
  // 4419: dage efter den sendte uges slut viser ingen retter (en plan, der gælder videre, er ikke handlet ind til).
  // Læsefejl eller ingen sendt uge fjerner intet, så Ugen er som før.
  let froms = null
  try {
    const svar = await client.from('kostplan_v1_plans').select('valid_from').eq('athlete_id', athleteId).eq('status', 'godkendt')
      .order('valid_from', { ascending: false }).limit(50)
    if (!svar?.error && Array.isArray(svar?.data)) froms = svar.data.map(p => p.valid_from)
  } catch { froms = null }
  const dage = await Promise.all(dates.map(async date => {
    if (froms && efterSendtUge(froms, date)) return { date, meals: [], efterUge: true }
    try {
      const plan = readAthletePlan(await createPlanAdapter({ enabled: true, athleteId, date, client }).loadActive(), athleteId, date)
      return ugeDagFraPlan(plan, date)
    } catch { failed++; return { date, meals: [] } }
  }))
  if (!isCurrent() || failed === dates.length) return null
  const raekker = bygUge(dage)
  // 4419: den sendte uge, som indkøbslisten også gælder, så Ugen og Indkøb nævner samme uge.
  raekker.sendtUge = froms ? sendtUge(froms) : null
  return raekker
}
