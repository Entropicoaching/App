import { mealKey } from '../../nutrition/controller.mjs'
import { foodChoices } from '../../nutrition/foodSearch.mjs'
import { rettensNavn, TYPEORD } from './ugeOverblikModel.mjs'

// 1899 (Marc 19. nov.: "rigtig simpelt og overskueligt at indtaste"): ren model
// for kortet "Kost i dag". Ingen ny tabel eller læsning; kun kostloggens og
// dagsplanens egne snapshots.
const fmt = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }).format(value)
const hele = value => fmt(Math.round(value))
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null

// Én linje: dagens tal mod mål. Ventende måltider tælles med og markeres.
// 3818: rækker i telefonens kø (sendes, når der er net) er allerede spist og tæller med; en række, kostloggen allerede har, tælles ikke to gange.
export function koeTael(snapshot, koeRows = [], date = snapshot?.date) {
  const kendte = new Set((snapshot?.logs ?? []).map(row => row?.id).filter(Boolean))
  return (Array.isArray(koeRows) ? koeRows : []).filter(row => row?.kind === undefined && row?.date === date && !kendte.has(row.id))
    .map(row => ({ id: row.id, values: { kcal: row.kcal, protein: row.protein } }))
}

// 4251: knappen Næste måltid nævner retten ("Næste: Kylling med ris"); er der kun en typebetegnelse, skjules knappen.
export function naesteKnapTekst(meal) {
  if (!meal) return null
  const ret = rettensNavn(meal)
  return ret && !TYPEORD.test(String(ret).trim()) ? `Næste: ${ret}` : null
}

// 4383 (fund i 4379: "kl. 21 viser Kost i dag stadig Næste: Morgenmad, når kun et senere måltid er spist"):
// næste måltid følger planens rækkefølge og tiden, ikke kun første uspiste.
// Seneste klokkeslæt (minutter efter midnat, dansk tid), hvor måltidstypen stadig er "næste"; ukendte typer har intet slut.
const SLUT = [[/eftermiddag/, 18 * 60], [/formiddag/, 12 * 60], [/morgen/, 12 * 60], [/frokost/, 15 * 60], [/aftensmad|^middag|^aften$/, 23 * 60]]
export function maaltidSlut(meal) {
  const navn = String(meal?.name ?? '').trim().toLowerCase()
  return SLUT.find(([re]) => re.test(navn))?.[1] ?? Infinity
}
// meals: planens måltider i rækkefølge. aaben(meal): måltidet er hverken spist, logget eller spærret.
// minut: minutter efter midnat i dag (dansk tid), eller null for en anden dag (så gælder kun rækkefølgen).
// Kun måltider efter dagens senest spiste kan være næste; af dem det første, hvis tid ikke er gået,
// ellers det sidste (dagens resterende måltid, selv om tiden er gået).
export function naesteMaaltid(meals, aaben, minut = null) {
  const liste = Array.isArray(meals) ? meals : []
  const sidsteSpist = liste.reduce((n, meal, i) => !aaben(meal) && !meal?.blocked ? i : n, -1)
  const kandidater = liste.slice(sidsteSpist + 1).filter(meal => aaben(meal))
  if (kandidater.length === 0) return null
  if (typeof minut !== 'number') return kandidater[0]
  return kandidater.find(meal => maaltidSlut(meal) > minut) ?? kandidater.at(-1)
}
// Dansk dato og minut efter midnat for et tidspunkt.
const kbhFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
export function kbhNu(now = new Date()) {
  const p = Object.fromEntries(kbhFmt.formatToParts(now).map(x => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, minut: Number(p.hour) * 60 + Number(p.minute) }
}

// 2739: målet er den aktive godkendte plan for i dag (snapshot.targets); profilens tal kun, når ingen plan gælder (targets er så selv profilen).
// 3854 valg A: planens protein kan ligge op til 5 % fra coachens mål; 4251: så vises coachens mål som målet.
// 4312: ligger planen længere fra profilen (fx 277 mod 160 g), er planen målet, og status- og mangellinjen bruger samme tal.
export function dagensMaal(snapshot) {
  const kcal = positive(snapshot?.targets?.kcal) ?? positive(snapshot?.profileTargets?.kcal)
  const plan = positive(snapshot?.targets?.protein), profil = positive(snapshot?.profileTargets?.protein)
  const protein = plan && profil && Math.abs(plan - profil) <= profil * 0.05 ? profil : plan ?? profil
  return { kcal, protein }
}

export function statusLinje(snapshot, pending = [], koe = []) {
  if (!snapshot?.loaded) return 'Henter dagens tal…'
  if (!snapshot.totals) return 'Dagens tal kan ikke lægges sammen. Se måltiderne i Ugen.'
  // 2392: ventende planmåltider (kunGemte) tælles ikke med, så summen aldrig går over målet, mens rækkerne gemmes.
  const extra = key => [...pending.filter(item => !item.kunGemte), ...koe].reduce((sum, item) => sum + (Number(item.values?.[key]) || 0), 0)
  const kcal = snapshot.totals.kcal + extra('kcal'), protein = snapshot.totals.protein + extra('protein')
  // 3955 (fund 11): hovedlinjen viser hele tal. 4251: ét proteinmål i samme form som kcal ("72 af 160 g protein").
  const { kcal: kcalMaal, protein: visMaal } = dagensMaal(snapshot)
  const tekst = `I dag ${hele(kcal)}${kcalMaal ? ` af ${hele(kcalMaal)}` : ''} kcal · ${hele(protein)}${visMaal ? ` af ${hele(visMaal)}` : ''} g protein`
  // 3818: en mislykket genhentning viser sidste gode tal; det står der, så summen ikke ligner et friskt tal.
  const slut = pending.length ? ' (gemmer)' : koe.length ? ' (på telefonen)' : ''
  return `${tekst}${slut}${snapshot.foraeldet ? ' · kan være forældet' : ''}`
}

// 4176 (4173 punkt 3): ved 390 px brød linjen midt i "58 / af 73 g protein". Linjen deles i bidder, der tegnes ubrydelige;
// den må kun brydes ved " · " og før "(...)". Lige pladser er bidder, ulige er skillerne; join('') giver teksten igen.
export const statusBidder = tekst => String(tekst).split(/( · | (?=\())/)

// 2942 (Marc 4. dec., fund 1 ja): hvad der mangler i dag mod samme mål som statuslinjen, fx "5 g protein mangler.".
// 3967: tallene vises som hele tal (rest og "nået" afgøres uafrundet; under 0,5 vises som 1). Kun mål, der findes; uden mål ingen linje. Ventende måltider tælles med som i statuslinjen.
export function manglerLinje(snapshot, pending = [], koe = []) {
  const dele = dagensDele(snapshot, pending, koe)
  if (!dele?.length) return null
  // 4001: resten regnes på de samme hele tal som statuslinjen. Står der "2.285 af 2.285 kcal", må der ikke stå "1 kcal mangler" lige under.
  const mangler = dele.filter(([rest]) => rest > 0)
  if (!mangler.length) return dele.length === 2 ? 'Dagens kcal og protein er nået.' : `Dagens ${dele[0][3] === 'kcal' ? 'kcal' : 'protein'} er nået.`
  return `${mangler.map(([rest, , , enhed]) => `${hele(rest)} ${enhed}`).join(' og ')} mangler.`
}

// Dagens dele mod målet: [rest, mål, spist, enhed] på hele tal; ventende måltider tælles med som i statuslinjen. Kun mål, der findes.
function dagensDele(snapshot, pending, koe) {
  if (!snapshot?.loaded || !snapshot.totals) return null
  const extra = key => [...pending.filter(item => !item.kunGemte), ...koe].reduce((sum, item) => sum + (Number(item.values?.[key]) || 0), 0)
  const { kcal, protein } = dagensMaal(snapshot)
  return [[kcal, 'kcal', 'kcal'], [protein, 'protein', 'g protein']].filter(([maal]) => maal)
    .map(([maal, key, enhed]) => { const nu = snapshot.totals[key] + extra(key); return [Math.round(maal) - Math.round(nu), maal, nu, enhed] })
}

// 4318 (Marc 15. dec.: "det skal være iniativt"): det kompakte kort viser øverst én kort linje med det, der mangler, fx "Mangler 137 g protein".
// Hvert tal ét sted: en rest, der står som tal i overskriften (målet eller det spiste), gentages ikke. Er dagen nået, ingen linje.
export function kompaktMangler(snapshot, pending = [], koe = []) {
  const dele = (dagensDele(snapshot, pending, koe) ?? []).filter(([rest, maal, nu]) => rest > 0 && hele(rest) !== hele(maal) && hele(rest) !== hele(nu))
  return dele.length ? `Mangler ${dele.map(([rest, , , enhed]) => `${hele(rest)} ${enhed}`).join(' og ')}` : null
}

// 2739: ét mål. Dagens plan er målet i statuslinjen, så der står ikke længere et andet profilmål under tallene.
export function maalLinje() { return null }

// 2369: én kort linje med varer og gram under et åbent planmåltid; samme gram som Vis detaljer (dayModel efter skalering).
// 2392: højst 6 varer vises alle; over 6 vises de 5 første og "+ N mere". Ingen varer giver ingen linje.
const gram = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 1 }).format(value)
export function planVarerLinje(meal, max = 6) {
  const foods = (meal?.foods ?? []).filter(food => food?.name && Number(food.grams) > 0)
  if (!foods.length) return null
  const vis = foods.length > max ? foods.slice(0, max - 1) : foods
  const linje = vis.map(food => `${food.name} ${gram(Number(food.grams))} g`).join(' · ')
  return foods.length > max ? `${linje} + ${foods.length - vis.length} mere` : linje
}

// Hurtige gentagelser: favoritter, i går og seneste måltider, uden dubletter.
// 3001: et måltid med samme nøgle som en af dagens rækker (snapshot.logs) vises ikke igen; fjernes rækken, vender det tilbage.
export function hurtigeMaaltider(snapshot, max = 4) {
  if (!snapshot?.loaded) return []
  const seen = new Set((snapshot.logs ?? []).map(row => mealKey(row))), out = []
  for (const meal of [...(snapshot.favorites ?? []), ...(snapshot.yesterday ?? []), ...(snapshot.recent ?? [])]) {
    const key = mealKey(meal)
    if (seen.has(key)) continue
    seen.add(key); out.push(meal)
    if (out.length >= max) break
  }
  return out
}

// 2501: "Spist igen" skjuler et måltid, hvis navn er et planmåltid, der allerede er spist eller logget i dag. Kun visningen;
// det, der gemmes i meal_logs, er uændret.
export function udenSpisteIDag(meals, planMeals, loggedeIds) {
  const spiste = new Set((Array.isArray(planMeals) ? planMeals : [])
    .filter(plan => plan.eaten || loggedeIds?.has?.(plan.id)).map(plan => String(plan.name ?? '').trim().toLowerCase()))
  return spiste.size ? meals.filter(meal => !spiste.has(String(meal.meal ?? '').trim().toLowerCase())) : meals
}

// Forslag til feltet "Nyt måltid": egne måltider (ét tryk) og basisfødevarer.
// Frida-fødevarer bruges kun i detaljerne, hvor deres egen adgang gælder.
export function forslag(snapshot, query, { maaltider = 3, foedevarer = 4 } = {}) {
  const needle = String(query ?? '').normalize('NFC').toLocaleLowerCase('da-DK').trim()
  if (needle.length < 2 || !snapshot?.loaded) return { meals: [], foods: [] }
  const seen = new Set(), meals = []
  for (const meal of [...(snapshot.favorites ?? []), ...(snapshot.recent ?? [])]) {
    const key = mealKey(meal)
    if (seen.has(key) || !meal.meal.toLocaleLowerCase('da-DK').includes(needle)) continue
    seen.add(key); meals.push(meal)
    if (meals.length >= maaltider) break
  }
  const all = snapshot.foods ?? []
  // 4294: Frida-fødevarerne foreslås kun, når atleten selv har slået dem til (Brug Frida-fødevarer i loggen i laget);
  // den gamle formular, der ellers bar dem, er væk fra Kost i dag (4288).
  const frida = snapshot.fridaLog?.status === 'enabled'
  const foods = foodChoices(all, needle, null).matches
    .filter(index => frida || !String(all[index]?.id ?? '').startsWith('frida55:'))
    .slice(0, foedevarer).map(index => ({ index, food: all[index] }))
  return { meals, foods }
}

export const detaljerNoegle = athleteId => `entropi2:kost-detaljer:v1:${encodeURIComponent(athleteId)}`
export function laesDetaljer(storage, athleteId) {
  try { return storage?.getItem(detaljerNoegle(athleteId)) === '1' } catch { return false }
}
export function gemDetaljer(storage, athleteId, open) {
  try { storage?.setItem(detaljerNoegle(athleteId), open ? '1' : '0') } catch { /* kun denne visning */ }
}

// 2154: "Alt fra i går" kopierer gårsdagens rækker. Samme navn som et planmåltid i dag beholdes; resten får dagens plannavn
// på plads i rækkefølgen (omdøbt måltid). Overskydende rækker beholder deres eget navn og tæller ikke som basemåltid.
export function iGaarMedPlannavne(iGaar, planNavne) {
  const fri = (planNavne ?? []).map(navn => String(navn ?? '').trim()).filter(Boolean)
  const tildelt = iGaar.map(meal => {
    const i = fri.indexOf(String(meal.meal ?? '').trim())
    return i === -1 ? null : fri.splice(i, 1)[0]
  })
  return iGaar.map((meal, i) => tildelt[i] ? meal : fri.length ? { ...meal, meal: fri.shift() } : meal)
}

// 2359b: "Spist igen" på et historisk måltid, hvis kcal og protein ligger inden for 10 % af et åbent planmåltid, logges under
// planmåltidets navn (som iGaarMedPlannavne), så planmåltidet ikke står åbent og maden ikke tæller som fri. Ellers uændret.
// aabne er kun de åbne planmåltider (ikke spist, ikke blokeret, ikke logget på anden vis), så et logget planmåltid matches ikke igen.
const inden10 = (value, maal) => maal > 0 && Math.abs(value - maal) <= maal * 0.1
export function spistIgenMedPlannavn(meal, aabne) {
  const kcal = Number(meal?.kcal), protein = Number(meal?.protein)
  if (!Number.isFinite(kcal) || !Number.isFinite(protein)) return { meal, plannavn: null }
  let bedst = null, afstand = Infinity
  for (const plan of Array.isArray(aabne) ? aabne : []) {
    const maalKcal = Number(plan?.values?.kcal), maalProtein = Number(plan?.values?.protein)
    if (!inden10(kcal, maalKcal) || !inden10(protein, maalProtein)) continue
    const d = Math.abs(kcal - maalKcal) / maalKcal + Math.abs(protein - maalProtein) / maalProtein
    if (d < afstand) { bedst = plan; afstand = d }
  }
  return bedst ? { meal: { ...meal, meal: bedst.name }, plannavn: bedst.name } : { meal, plannavn: null }
}

// 2387: en logget række under et planmåltids navn, hvis kcal eller protein ligger uden for 10 % af planmåltidet, er andre retter end planen.
export const andreRetterEndPlan = (row, meal) => !!meal?.values && (!inden10(Number(row?.kcal), Number(meal.values.kcal)) || !inden10(Number(row?.protein), Number(meal.values.protein)))
// 4001: samme retter i en anden mængde. Rettes portionen på én telefon, ser en anden telefon kun rækken (uden kvittering);
// er kcal og protein skaleret ens mod planmåltidet, er det planens mad i en anden mængde, ikke andre retter.
export const andenMaengdeAfPlan = (row, meal) => {
  const kcal = Number(row?.kcal), protein = Number(row?.protein), planKcal = Number(meal?.values?.kcal), planProtein = Number(meal?.values?.protein)
  if (![kcal, protein, planKcal, planProtein].every(v => Number.isFinite(v) && v > 0)) return false
  const rk = kcal / planKcal, rp = protein / planProtein
  return Math.abs(rk - rp) <= 0.06 * Math.max(rk, rp)
}
// 4001: "tryk på navnet for at rette mængden" kun når mindst én af de viste rækker kan rettes.
export const kanRetteNogen = (listen, redigerbare) => (listen ?? []).some(row => redigerbare?.has?.(row?.id))
export function iGaarAndreRetter(iGaar, planMeals) {
  const meals = new Map((planMeals ?? []).map(meal => [String(meal.name ?? '').trim(), meal]))
  return iGaarMedPlannavne(iGaar, [...meals.keys()]).some(row => meals.has(String(row.meal ?? '').trim()) && andreRetterEndPlan(row, meals.get(String(row.meal ?? '').trim())))
}
