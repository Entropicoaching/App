// 4418 (Marc 18. dec.: "kost interfasen og generelt hele elementet er stadig ikke perfekt, den forvirrer"; 15. dec.:
// "forvent ikke altid brugeren sætter sig og læser alt i kronologisk rækkefølge, det skal være intuitivt"):
// ren model for "I dag" øverst på Kost. Dagens planmåltider i tidsrækkefølge med klokkeslæt, varer i gram, kcal og protein.
// Planen har intet tidsfelt: klokkeslættet læses af navnet ("Kl. 09:30 · Mellemmåltid"), ellers et fast tidspunkt for typen,
// og et mellemmåltid uden tid lægges midt mellem nabomåltiderne.
import { rettensNavn } from './ugeOverblikModel.mjs'
import { planVarerLinje } from './kostIDagModel.mjs'

const KL = /^\s*kl\.?\s*(\d{1,2})[.:](\d{2})\s*[·\-–:]?\s*/i
// Fast tidspunkt (minutter efter midnat) pr. måltidstype; rækkefølgen tæller (eftermiddag før middag, aftensnack før aften).
const TYPER = [[/morgen/, 7 * 60], [/formiddag/, 10 * 60], [/frokost/, 12 * 60], [/eftermiddag/, 15 * 60], [/før træning|foer traening/, 16 * 60],
  [/efter træning|efter traening/, 17 * 60 + 30], [/aftensnack|aftenmad snack|natmad/, 21 * 60], [/aftensmad|^middag|aftenmåltid|^aften/, 18 * 60 + 30]]
const TYPE_NAVN = [[/morgen/, 'Morgenmad'], [/formiddag/, 'Formiddag'], [/frokost/, 'Frokost'], [/eftermiddag/, 'Eftermiddag'], [/før træning/, 'Før træning'],
  [/efter træning/, 'Efter træning'], [/aftensnack/, 'Aftensnack'], [/aftensmad|^middag|aftenmåltid|^aften/, 'Aftensmad'], [/mellem|snack/, 'Mellemmåltid']]

const hhmm = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const tal = value => new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 }).format(Math.round(Number(value) || 0))

// Klokkeslæt fra navnet eller typen; null for et mellemmåltid uden tid.
export function navnetsTid(name) {
  const n = String(name ?? '')
  const kl = KL.exec(n)
  if (kl && Number(kl[1]) < 24 && Number(kl[2]) < 60) return Number(kl[1]) * 60 + Number(kl[2])
  const lav = n.toLowerCase()
  return TYPER.find(([re]) => re.test(lav))?.[1] ?? null
}

// Måltidstypen uden klokkeslæt ("Kl. 09:30 · Mellemmåltid" -> "Mellemmåltid").
export function typeNavn(name) {
  const uden = String(name ?? '').replace(KL, '').trim()
  const lav = uden.toLowerCase()
  return TYPE_NAVN.find(([re]) => re.test(lav))?.[1] ?? null
}

// meals: planens måltider i planens rækkefølge. Giver [{ meal, minut, tid }] sorteret efter tid (lige tider i planens rækkefølge).
export function iTidsraekkefoelge(meals) {
  const liste = (Array.isArray(meals) ? meals : []).map((meal, i) => ({ meal, i, minut: navnetsTid(meal?.name) }))
  // Uden tid: midt mellem forrige og næste måltid med tid i planens rækkefølge, rundet til et halvt kvarter.
  for (const x of liste) {
    if (x.minut !== null) continue
    const foer = liste.slice(0, x.i).reverse().find(y => y.minut !== null)?.minut
    const efter = liste.slice(x.i + 1).find(y => navnetsTid(y.meal?.name) !== null)
    const e = efter ? navnetsTid(efter.meal.name) : null
    const midt = foer != null && e != null && e > foer ? (foer + e) / 2 : foer != null ? foer + 120 : e != null ? e - 120 : 12 * 60
    x.minut = Math.min(23 * 60 + 30, Math.max(5 * 60, Math.round(midt / 30) * 30))
  }
  return liste.sort((a, b) => a.minut - b.minut || a.i - b.i).map(({ meal, minut }) => ({ meal, minut, tid: hhmm(minut) }))
}

// Én række pr. måltid til "I dag": "kl. 07:00 · Morgenmad", retten, varer i gram og "259 kcal · 9 g protein".
export function iDagRaekker(meals, { spist = () => false } = {}) {
  return iTidsraekkefoelge(meals).map(({ meal, tid, minut }) => {
    const type = typeNavn(meal.name)
    const ret = rettensNavn(meal)
    // Er retten kun varernes navne ("Rugbrød og Æble"), står varerne med gram lige under; så vises den ikke to gange.
    const varenavne = (meal?.foods ?? []).map(food => food?.name).filter(Boolean).slice(0, 2).join(' og ')
    return {
      id: meal.id, meal, tid, minut,
      overskrift: `kl. ${tid}${type ? ` · ${type}` : ''}`,
      ret: ret && ret !== type && ret !== varenavne ? ret : null,
      varer: planVarerLinje(meal),
      tal: meal?.values ? `${tal(meal.values.kcal)} kcal · ${tal(meal.values.protein)} g protein` : null,
      spist: spist(meal) === true,
      spaerret: !!meal?.blocked || meal?.canSave === false,
    }
  })
}

// Brugertesten (4418): "appen siger ikke selv, hvad der er nu". Nu er det første uspiste måltid, hvis tid højst er 90 minutter
// passeret; er alle passeret, det sidste uspiste. minut: minutter efter midnat i dag (dansk tid), eller null for en anden dag (første uspiste).
export function nuId(raekker, minut = null) {
  const aabne = raekker.filter(r => !r.spist && !r.spaerret)
  if (!aabne.length) return null
  if (typeof minut !== 'number') return aabne[0].id
  return (aabne.find(r => r.minut >= minut - 90) ?? aabne.at(-1)).id
}

// Det lille dagstal under måltiderne: statusLinje uden "I dag" foran (overskriften siger det allerede).
export const dagstal = linje => String(linje ?? '').replace(/^I dag\s+/, '')
