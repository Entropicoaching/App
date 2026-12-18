// Ordre 4228: fremgang i top set og e1RM pr. hovedløft, ét tryk fra passet, og
// én linje efter et loget top set med ændringen mod sidste gang.
// Kun sætlog, der findes i produktion (exercise_logs); mangler data, gives intet tal.
// Samme regler som resten af appen: Epley (estimatedOneRepMax), kun tunge sæt
// (erTungtSaet: højst 8 reps, ikke backoff, teknik eller volumen) og aldrig "Pas lavet".
import { HOVEDLOEFT_FAMILIER, hovedloeftFamilie, erTungtSaet, erAntagetSaet, estimatedOneRepMax } from '../../../exerciseProgress.js'
import { ugenoegle } from '../../../volume/ugenoegle.js'
import { planKg } from '../../../planKg.mjs'

const dagFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit' })
const visDato = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short', timeZone: 'Europe/Copenhagen' })
const tal = v => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string' || !/^\s*\d+(?:[.,]\d+)?\s*$/.test(v)) return null
  return Number(v.trim().replace(',', '.'))
}
const tid = v => typeof v === 'string' ? Date.parse(v) : NaN
export const kopenhavnDag = at => dagFormat.format(at)

// Et gyldigt tungt sæt af et hovedløft, ellers null. Eksporteres til fremgangsrapporten (4407).
export function tungtSaet(row, navn) {
  if (!row || row.skipped || row._optimistic || row.antaget === true || erAntagetSaet(row)) return null
  const weight = tal(row.weight), reps = tal(row.reps_completed), at = tid(row.logged_at), rpe = tal(row.rpe_actual), rpePlan = tal(row.rpe_planned)
  if (!(weight > 0) || !Number.isSafeInteger(reps) || !Number.isFinite(at) || !erTungtSaet(navn, reps)) return null
  // Ordre 4406: planens RPE for sættet (exercise_logs.rpe_planned) følger med, når den findes.
  return { weight, reps, at, e1rm: estimatedOneRepMax(weight, reps), rpe: rpe > 0 && rpe <= 10 ? rpe : null, rpePlan: rpePlan > 0 && rpePlan <= 10 ? rpePlan : null }
}
export const tungere = (a, b) => !b || a.weight > b.weight || (a.weight === b.weight && a.reps > b.reps)

// rows: exercise_logs med exercises(name). Giver pr. hovedløft med data top set og bedste e1RM pr. uge,
// nyeste uge først, højst `uger` uger. Løft uden tunge sæt udelades.
export function hovedloeftUger(rows, { now, uger = 8 } = {}) {
  const pr = new Map()
  for (const row of rows || []) {
    const navn = row?.exercises?.name
    const familie = typeof navn === 'string' ? hovedloeftFamilie(navn) : null
    const saet = familie && tungtSaet(row, navn)
    if (!saet || (Number.isFinite(now) && saet.at > now)) continue
    const uge = ugenoegle(row.logged_at)
    if (!uge) continue
    if (!pr.has(familie)) pr.set(familie, new Map())
    const cur = pr.get(familie).get(uge) || { uge, top: null, e1rm: 0 }
    if (tungere(saet, cur.top)) cur.top = saet
    cur.e1rm = Math.max(cur.e1rm, saet.e1rm)
    pr.get(familie).set(uge, cur)
  }
  return HOVEDLOEFT_FAMILIER.filter(f => pr.has(f.key)).map(f => ({ key: f.key, label: f.label,
    uger: [...pr.get(f.key).values()].sort((a, b) => b.uge.localeCompare(a.uge)).slice(0, uger)
      .map(u => ({ uge: u.uge, weight: u.top.weight, reps: u.top.reps, ...(u.top.rpe != null ? { rpe: u.top.rpe } : {}), ...(u.top.rpePlan != null ? { rpePlan: u.top.rpePlan } : {}), e1rm: Math.round(u.e1rm) })) }))
}

export const ugeTekst = uge => `Uge ${Number(uge.slice(6))}`
// Ordre 4366: top sættets RPE står med, når atleten har logget den.
export const ugeLinje = u => `${planKg(u.weight)} kg × ${u.reps}${u.rpe != null ? ` @ RPE ${planKg(u.rpe)}` : ''} · e1RM ${u.e1rm} kg`

const fortegn = n => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${planKg(Math.abs(n))}`

// logs: dagens bekræftede sæt i passet; exercises: passets øvelser; history: p.lastSetsByName
// (seneste sæt pr. foldet navn). Er det senest loggede sæt dagens top set i et hovedløft, og findes
// et top set fra en tidligere dag, gives én linje med ændringen i kg og e1RM. Ellers null.
export function topSetAendring({ logs, exercises, history, now }) {
  if (!Array.isArray(logs) || !Array.isArray(exercises) || !history || !Number.isFinite(now)) return null
  const navnFor = id => exercises.find(ex => ex?.id === id)?.name
  const idag = kopenhavnDag(now)
  let seneste = null
  for (const row of logs) {
    const navn = navnFor(row?.exercise_id), saet = typeof navn === 'string' && tungtSaet(row, navn)
    if (!saet || saet.at > now || kopenhavnDag(saet.at) !== idag) continue
    if (!seneste || saet.at > seneste.saet.at || (saet.at === seneste.saet.at && row.set_number > seneste.row.set_number))
      seneste = { row, saet, navn }
  }
  const familie = seneste && hovedloeftFamilie(seneste.navn)
  if (!familie) return null
  // Dagens top set: intet andet tungt sæt af øvelsen i dag er tungere.
  for (const row of logs) {
    if (row === seneste.row || row?.exercise_id !== seneste.row.exercise_id) continue
    const saet = tungtSaet(row, seneste.navn)
    if (saet && kopenhavnDag(saet.at) === idag && tungere(saet, seneste.saet)) return null
  }
  // Sidste gang: seneste tidligere dag med et tungt sæt af samme hovedløft; dagens tungeste sæt.
  const dage = new Map()
  for (const [navn, rows] of Object.entries(history)) {
    if (hovedloeftFamilie(navn) !== familie || !Array.isArray(rows)) continue
    for (const row of rows) {
      const saet = tungtSaet(row, navn)
      if (!saet || kopenhavnDag(saet.at) >= idag) continue
      const dag = kopenhavnDag(saet.at)
      if (tungere(saet, dage.get(dag))) dage.set(dag, saet)
    }
  }
  const sidsteDag = [...dage.keys()].sort().at(-1)
  if (!sidsteDag) return null
  const sidst = dage.get(sidsteDag), nu = seneste.saet
  const kg = Math.round((nu.weight - sidst.weight) * 10) / 10, e1rm = Math.round(nu.e1rm) - Math.round(sidst.e1rm)
  return { familie, kg, e1rm, sidst, nu,
    tekst: `Top set ${planKg(nu.weight)} kg × ${nu.reps}: ${fortegn(kg)} kg og e1RM ${fortegn(e1rm)} kg mod sidst (${visDato.format(sidst.at)})` }
}
