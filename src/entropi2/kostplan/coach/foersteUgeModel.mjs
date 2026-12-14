// Ordre 4191: første kostuge ud fra kostønskerne, lavet i appen med den eksisterende regnemodel (opskriftUge.mjs,
// samme som skillen entropi-kost) og skrevet som usendt udkast (én plan pr. dag, status forslag, version 1), præcis
// som "Start fra sidste uge" (copyLastWeek). Der godkendes intet her; coachen sender ugen med "Send uge til atleten".
// Kulhydrat og fedt følger skillens regel: fedt 27 % af kcal / 9, mindst 0,5 g pr. kg, rundet til 5 g; kulhydrat
// er resten. Målet er athletes.kcal_target og protein_target, aldrig et nyt mål.
// Filnavnet er foersteUgeModel (ikke foersteUge), fordi Windows ikke skelner store og små bogstaver fra FoersteUge.mjs.
import { readClaudeWeek, plusDage } from './claudeWeekModel.mjs'
import { praefTilSkill, praefTekst } from '../praeferencer/praefKlient.mjs'

const PLANS = 'kostplan_v1_plans', VERSIONS = 'kostplan_v1_versions'
const rund5 = v => Math.round(v / 5) * 5
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
const dato = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'))

// Næste mandag efter i dag (er i dag mandag, så om en uge), som skillen.
export function naesteMandag(today) {
  if (!dato(today)) throw Error('Dagen mangler.')
  const d = new Date(today + 'T00:00:00Z')
  const frem = (8 - d.getUTCDay()) % 7 || 7
  return plusDage(today, frem)
}
export const maalTilGoal = goal => (goal === 'cut' ? 'cut' : goal === 'bulk' ? 'bulk' : 'vedligehold')

// Input til regnemodellen. personer: hvor mange budgettet deles på (fra husstanden; 1 uden).
export function foersteUgeInput({ athlete, praefRow, personer = 1, today, start = null }) {
  if (!uuid(athlete?.id)) throw Error('Atleten mangler.')
  const kcal = Number(athlete.kcal_target), protein = Number(athlete.protein_target)
  if (!(kcal > 0) || !(protein > 0)) throw Error('Atleten mangler et kostmål (kcal og protein). Sæt det under Kost & mål først.')
  const { praef, noter } = praefTilSkill(praefRow, { personer })
  const kg = Number(athlete.bodyweight) > 0 ? Number(athlete.bodyweight) : null
  const fat = Math.max(rund5(0.27 * kcal / 9), kg ? rund5(0.5 * kg) : 0)
  const carb = rund5((kcal - 4 * protein - 9 * fat) / 4)
  if (!(carb >= 0)) throw Error('Målet giver ikke plads til kulhydrat: protein og fedt fylder mere end kcal. Ret målet først.')
  if (kg && carb < 3 * kg) noter.push(`Kulhydrat ${carb} g er under 3 g pr. kg kropsvægt.`)
  if (!kg) noter.push('Kropsvægt mangler: fedtbunden på 0,5 g pr. kg er ikke brugt.')
  const first = start ?? naesteMandag(today)
  if (!dato(first) || first < today) throw Error('Startdagen skal være i dag eller senere.')
  const ind = { athleteId: athlete.id, goal: maalTilGoal(athlete.goal), intensity: 0.5,
    rationale: `Første uge ud fra kostønskerne (${praefTekst(praefRow)}). Ret dagene og send ugen.`,
    basisAsOf: today, targets: { kcal, protein, as_of: today }, carb, fat, start: first, ...(kg ? { kropsvaegt: kg } : {}) }
  return { ind, praef, noter, start: first, dates: Array.from({ length: 7 }, (_, i) => plusDage(first, i)) }
}

// Bygger ugen og skriver den som udkast. opskriftUge hentes først ved brug (egen chunk; den fulde opskriftbog).
export async function lavFoersteUge({ client, athlete, today, praefRow, personer = 1, start = null, fri = 0, laesModel = () => import('../opskriftUge.mjs') }) {
  if (typeof client?.from !== 'function') throw Error('Ugen kunne ikke laves.')
  const { ind, praef, noter, dates } = foersteUgeInput({ athlete, praefRow, personer, today, start })
  const eksisterende = await client.from(PLANS).select('id,valid_from,status').eq('athlete_id', athlete.id).in('valid_from', dates).limit(50)
  if (eksisterende?.error || !Array.isArray(eksisterende.data)) throw Error('Ugen kunne ikke læses. Prøv igen.')
  const optaget = eksisterende.data.filter(p => p.status !== 'arkiveret').map(p => p.valid_from).sort()
  if (optaget.length) throw Error(`Der ligger allerede en plan ${optaget[0]}${optaget.length > 1 ? ` og ${optaget.length - 1} dage til` : ''}. Arkivér eller send den først.`)
  const { opskriftUge } = await laesModel()
  let bygget
  try { bygget = opskriftUge(ind, praef, { fri }) } catch (e) { throw Error(`Regnemodellen stoppede: ${e.message}`) }
  const { tjekUgeplan } = await import('../../../../scripts/kostplan/forslag.mjs')
  const plan = tjekUgeplan(bygget.ugeplan)
  const id = () => { const v = globalThis.crypto.randomUUID(); if (!uuid(v)) throw Error('Ugen kunne ikke laves.'); return v }
  const nye = []
  for (let i = 0; i < plan.days.length; i++) {
    const d = plan.days[i]
    const opskrifter = bygget.ugeplan.days[i].meals.map(m => m.opskrift_id ?? null)
    const planId = id()
    const p = await client.from(PLANS).insert({ id: planId, athlete_id: athlete.id, valid_from: d.date }).select('id')
    if (p?.error) throw Error('Ugen blev ikke gemt helt. Hent ugen igen.')
    const versionId = id()
    nye.push(versionId)
    const v = await client.from(VERSIONS).insert({ id: versionId, plan_id: planId, version_no: 1, effective_from: d.date, basis_as_of: plan.basisAsOf,
      calculation_basis: { ...plan.calculationBasis, fri_pct: fri, opskrift_ids: opskrifter }, rationale: plan.rationale, goal: plan.goal, intensity: plan.intensity, meals: d.meals }).select('id')
    if (v?.error) throw Error('Ugen blev ikke gemt helt. Hent ugen igen.')
  }
  const week = await readClaudeWeek({ client, athlete, today, start: plan.days[0].date })
  if (week.state !== 'ready' || week.days.some((d, i) => d.versionId !== nye[i])) throw Error('Ugen blev ikke bekræftet. Hent ugen igen.')
  return { week, noter, tekst: bygget.tekst, kr: bygget.kr, indkoebTekst: bygget.indkoebTekst }
}
