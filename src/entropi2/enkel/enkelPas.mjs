// Ordre 3190: enkel visning. Ren model: ugens pas som linjer, og hvilke sæt "Pas lavet" gemmer som planlagt.
// Kun det, planen siger: vægt fra recommended_weight, reps fra planen, RPE fra intensiteten. Ingen forslag,
// ingen sidste log og ingen opfundne kg: står der kun RPE, gemmes reps og RPE (vægt tom, som et sæt uden kg i dag).
import { planReps } from './pasLavetRegel.mjs'
import { parseInputNumber } from '../../inputValues.js'
import { PAS_LAVET_NOTE } from '../../exerciseProgress.js'
import { calendarDay, addCalendarDays } from '../../calendarDate.js'
import { startOfWeek } from '../home/homeModel.mjs'
import { sessionPrescription } from '../session/sessionPrescription.mjs'
import { parsePlannedRest } from '../session/tempo/tempoParser.mjs'
import { standardPauseSeconds } from '../session/standardPause.mjs'
import { exerciseViewGroups } from '../../exerciseSetView.js'

const UGEDAGE = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag']
const antal = value => { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 0 }
const tal = value => String(value).replace('.', ',')

// Planens kg; 0, tomt eller ugyldigt giver null (så gemmes ingen opfundne kg).
export function planKg(ex) {
  const kg = parseInputNumber(ex?.recommended_weight)
  return Number.isFinite(kg) && kg > 0 ? kg : null
}

// Ordre 3326: planReps bor i pasLavetRegel.mjs, så weekSessions kan bruge samme regel uden at hente enkel visning.
export { planReps }

// Ordre 3353: seneste loggede kg for samme øvelsesnavn (exerciseHistory: navn med småt, nyeste dato først, kun sæt med kg).
// Det tungeste sæt fra den seneste dag, som i fuld visning. Ingen log giver null.
export function senesteKg(historik, navn) {
  const dage = historik?.[String(navn ?? '').trim().toLowerCase()]
  if (!Array.isArray(dage)) return null
  for (const dag of dage) {
    const kg = Math.max(0, ...(Array.isArray(dag?.sets) ? dag.sets : []).map(sat => parseInputNumber(sat?.weight)).filter(Number.isFinite))
    if (kg > 0) return kg
  }
  return null
}

// "4 sæt × 4-6 gentagelser · 80 kg · RPE 8"; uden kg står "vælg selv vægten". Uden RPE står intensiteten, som coachen skrev den.
// Ordre 3300: rummer teksten mere end et rent RPE-tal ("RPE 7-8", "2 RIR", "80%"), står den, som den er, også ved siden af kg.
// Ordre 3858: sæt og gentagelser i ord, og "Sidst løftet", så seneste log ikke læses som et krav.
const taelOrd = (n, ental, flertal) => String(n) === '1' ? `1 ${ental}` : `${n} ${flertal}`
// Ordre 3874: RPE og RIR forklaret i ord; kun teksten, intet gemmes. RPE 8 = 2 gentagelser tilbage; RPE 8.5 = 1 til 2.
const tilbage = n => n === '0' ? 'ingen gentagelser tilbage' : `stop med ${taelOrd(n, 'gentagelse', 'gentagelser')} tilbage`
const rpeIOrd = r => r >= 6 && r <= 10 ? `RPE ${tal(r)} (${tilbage(r % 1 ? `${~~(10 - r)} til ${~~(11 - r)}` : `${10 - r}`)})` : `RPE ${tal(r)}`
const rirIOrd = t => { const m = /^(\d+(?:-\d+)?)\s*RIR$/i.exec(t); return m ? `${tilbage(m[1])} (${t})` : t }
export function planLinje(ex, parsePlannedRpe, historik) {
  const sets = antal(ex?.sets), reps = String(ex?.reps ?? '').trim()
  const kg = planKg(ex), tekst = String(ex?.intensity ?? '').trim()
  const rpe = typeof parsePlannedRpe === 'function' ? parsePlannedRpe(ex?.intensity) : null
  const renRpe = /^(?:RPE\s*|@\s*)\d+(?:[.,]\d+)?$/i.test(tekst)
  const gentagelser = /^\d+(?:\s*[-–]\s*\d+)?$/.test(reps) ? taelOrd(reps, 'gentagelse', 'gentagelser') : reps
  const maengde = [sets ? taelOrd(sets, 'sæt', 'sæt') : null, gentagelser || null].filter(Boolean)
  const vaegt = kg != null ? `${tal(kg)} kg` : maengde.length ? 'vælg selv vægten' : null
  const intensitet = tekst && !renRpe ? rirIOrd(tekst) : rpe != null ? rpeIOrd(rpe) : null
  const linje = [maengde.join(' × '), vaegt, intensitet].filter(Boolean).join(' · ')
  // Ordre 3353: uden anbefalet vægt vises seneste loggede kg; intet forslag, og intet gemmes.
  const sidst = kg == null ? senesteKg(historik, ex?.name) : null
  return sidst == null ? linje : [linje, `Sidst løftet: ${tal(sidst)} kg`].filter(Boolean).join(' · ')
}

// Ordre 4202 (Marc 14. dec.: "simpel visning er en kæmpe tekstvæg, det skal gøres synligt og overskueligt for løfteren"):
// samme tal som planLinje, delt op i felter til et kort, der kan læses midt i et sæt. Intet nyt gemmes.
const intensitetMaerke = (ex, parsePlannedRpe) => {
  const tekst = String(ex?.intensity ?? '').trim()
  const rpe = typeof parsePlannedRpe === 'function' ? parsePlannedRpe(ex?.intensity) : null
  if (tekst && !/^(?:RPE\s*|@\s*)\d+(?:[.,]\d+)?$/i.test(tekst)) {
    const m = /^(\d+(?:-\d+)?)\s*RIR$/i.exec(tekst)
    return { maerke: tekst, forklaring: m ? tilbage(m[1]) : null }
  }
  if (rpe == null) return null
  const forklaring = rpe >= 6 && rpe <= 10 ? tilbage(rpe % 1 ? `${~~(10 - rpe)} til ${~~(11 - rpe)}` : `${10 - rpe}`) : null
  return { maerke: `RPE ${tal(rpe)}`, forklaring }
}
export function kortData(ex, parsePlannedRpe, historik) {
  const saet = antal(ex?.sets) || null, reps = String(ex?.reps ?? '').trim() || null
  const kg = planKg(ex)
  const sidst = kg == null ? senesteKg(historik, ex?.name) : null
  const pause = pauseLinje(ex)
  return { navn: ex?.name || 'Øvelse', kg: kg == null ? null : tal(kg), sidst: sidst == null ? null : tal(sidst),
    saet, reps: reps && /^amrap$/i.test(reps) ? 'max' : reps, intensitet: intensitetMaerke(ex, parsePlannedRpe),
    pause: pause.startsWith('Pause: ') ? pause.slice(7).replace(/ \(standard\)$/, '') : pause, kanKrydses: saet != null && planReps(ex?.reps) != null }
}

// Ordre 4202: top set fremhæves. Et navn med "top set" er top set; ellers er det tungeste af flere rækker af samme løft
// i træk (fx 1 × 3 tungt og 3 × 5 lettere) "Tungeste sæt", når det er entydigt.
export function fremhaevning(exercises) {
  const ud = new Map()
  for (const gruppe of exerciseViewGroups(Array.isArray(exercises) ? exercises : [])) {
    const top = gruppe.rows.filter(r => r.type === 'top')
    if (top.length > 0) { for (const r of top) if (r.ex?.id != null) ud.set(r.ex.id, 'Top set'); continue }
    if (gruppe.rows.length < 2) continue
    const kg = gruppe.rows.map(r => planKg(r.ex) ?? 0), max = Math.max(...kg)
    if (max > 0 && kg.filter(k => k === max).length === 1) ud.set(gruppe.rows[kg.indexOf(max)].ex?.id, 'Tungeste sæt')
  }
  return ud
}

// Ordre 3843: samme pausetekst som passets oversigt (3837): programmets pause, ellers standardpausen. Enkel har intet ur, så den står altid.
export function pauseLinje(ex) {
  const rest = parsePlannedRest(sessionPrescription(ex).restSeconds)
  if (rest.status === 'valid') return `Pause: ${rest.label}`
  if (rest.status === 'invalid') return 'Planlagt pause kan ikke læses'
  return `Pause: ${parsePlannedRest(`${standardPauseSeconds(ex)} sek`).label} (standard)`
}

// Ordre 3288: 'idag' eller 'kommer' for et pas med fast ugedag i ugen; null for tidligere pas, pas uden ugedag og ukendt dato.
// Ugens start er den samme som Hjems (startOfWeek i homeModel).
export function pasDag(session, week, allWeeks, now) {
  try {
    const dag = session?.weekday
    const today = calendarDay(now)
    if (!Number.isInteger(dag) || dag < 0 || dag > 6 || !today || !week) return null
    const start = startOfWeek(Array.isArray(allWeeks) ? allWeeks : [week], week, week, today)
    if (!start || start > today || addCalendarDays(start, 6) < today) return null
    const dato = addCalendarDays(start, dag)
    return dato === today ? 'idag' : dato > today ? 'kommer' : null
  } catch { return null }
}

// Ordre 3255: fast note på sæt gemt med "Pas lavet", så coach og check-in kan skelne et antaget sæt fra et logget.
// Ordre 3285: konstanten bor i exerciseProgress.js ved erAntagetSaet, som rekorder og e1RM læser.
export { PAS_LAVET_NOTE }

const loggetRaekke = (logs, exId, n) => (Array.isArray(logs) ? logs : []).find(l => l && l.exercise_id === exId && l.set_number === n)
const logget = (logs, exId, n) => loggetRaekke(logs, exId, n) != null

// De sæt, der mangler i passet, med planens tal. input har samme form som atletens felter i dagens pas.
export function planlagteSaet(session, exerciseLogs, parsePlannedRpe) {
  const saet = []
  for (const ex of Array.isArray(session?.exercises) ? session.exercises : []) {
    if (!ex?.id) continue
    const totalSets = antal(ex.sets), kg = planKg(ex), reps = planReps(ex.reps)
    const plannedRpe = typeof parsePlannedRpe === 'function' ? parsePlannedRpe(ex.intensity) : null
    for (let n = 1; n <= totalSets; n++) {
      if (logget(exerciseLogs, ex.id, n)) continue
      // Ordre 3284: AMRAP og "frit" har intet reps-tal; de springes over her og skrives af atleten selv under Ret.
      if (reps == null) continue
      saet.push({ ex, exerciseId: ex.id, setNumber: n, totalSets, reps, plannedRpe,
        input: { weight: kg == null ? '' : String(kg), reps: reps == null ? '' : String(reps),
          rpe: plannedRpe == null ? '' : String(plannedRpe), note: PAS_LAVET_NOTE } })
    }
  }
  return saet
}

// Den almindelige sætskriver med planens tal; samme kø og samme exercise_logs-række som et sæt logget i hånden.
// Hjem: Dagens pas' skriver (logDagensPasSet). Program: Log-knappens skriver (logSet).
export const homeGem = onLogSet => saet => onLogSet(saet.ex, saet.setNumber, saet.totalSets, saet.reps, saet.plannedRpe, saet.input,
  { preserveMissingRpe: saet.plannedRpe == null })
export const programGem = logSet => saet => logSet(saet.exerciseId, saet.setNumber, saet.totalSets, saet.reps, saet.plannedRpe,
  { localFallback: true, inputOverride: saet.input, preserveMissingRpe: saet.plannedRpe == null })

// planned: alle planlagte sæt; done: sæt med en række (logget eller sprunget over).
export function pasStatus(session, exerciseLogs) {
  // Ordre 3284: sæt uden reps-tal (AMRAP, frit) tæller ikke med i "lavet"; skrivSelv er dem, der stadig mangler.
  // Ordre 3297: udenAntal er øvelser uden læseligt sætantal (giver 0 sæt); sprunget er sæt med en række, der er sprunget over.
  let planned = 0, done = 0, taelleligt = 0, taellDone = 0, skrivSelv = 0, udenAntal = 0, sprunget = 0
  for (const ex of Array.isArray(session?.exercises) ? session.exercises : []) {
    const sets = antal(ex?.sets), tal = planReps(ex?.reps) != null
    if (sets === 0) udenAntal++
    planned += sets
    for (let n = 1; n <= sets; n++) {
      const l = loggetRaekke(exerciseLogs, ex?.id, n)
      if (l) { done++; if (l.skipped === true) sprunget++ }
      if (tal) { taelleligt++; if (l) taellDone++ } else if (!l) skrivSelv++
    }
  }
  return { planned, done, skrivSelv, udenAntal, sprunget, lavet: taelleligt > 0 && taellDone >= taelleligt }
}

export function pasTitel(session, index) {
  const dag = Number.isInteger(session?.weekday) && session.weekday >= 0 && session.weekday <= 6 ? UGEDAGE[session.weekday] : null
  const titel = typeof session?.title === 'string' && session.title.trim() ? session.title.trim() : `Pas ${index + 1}`
  return dag ? `${dag} · ${titel}` : titel
}

// Ét tryk på "Pas lavet": sættene gemmes først efter ventetiden, så "Fortryd" ikke skal slette noget.
// Lukkes appen eller skiftes fanen inden, gemmes de straks (flush). gem(saet) er den almindelige sætskriver.
export function lavPasLavet({ gem, ventetid = 10000, timers = globalThis, onChange = () => {} } = {}) {
  const venter = new Map(), gemmer = new Set(), gemt = new Set(), fejlet = new Set(), skrevet = new Map()
  // Ordre 3589: nøglen rummer slagsen (sprunget eller gemt), så et sæt sprunget over i et fejlet "Ikke lavet"
  // ikke tæller som gemt, når atleten bagefter trykker "Pas lavet".
  const noegle = s => `${s?.sprunget === true ? 'sprunget' : 'gemt'}:${s?.exerciseId}:${s?.setNumber}`
  async function udfoer(sessionId) {
    const job = venter.get(sessionId)
    if (!job) return false
    timers.clearTimeout(job.timer)
    venter.delete(sessionId)
    gemmer.add(sessionId)
    onChange()
    let ok = true
    // Alle sæt startes med det samme gennem den samme kø som almindelig sætlogning: hvert sæt lægges i den lokale kø
    // synkront, så en lukket eller genindlæst side aldrig efterlader et halvt pas (ordre 3248).
    // Ordre 3293: sæt, der allerede er gemt i et tidligere forsøg, skrives ikke igen (ingen dubletter).
    const klar = skrevet.get(sessionId) ?? new Set(); skrevet.set(sessionId, klar)
    const svar = await Promise.all(job.saet.filter(saet => !klar.has(noegle(saet))).map(async saet => {
      let sat = false
      // Ordre 3589: skriverne svarer true/false; kun et udtrykkeligt false (eller en kastet fejl) er ikke gemt.
      try { sat = await gem(saet) !== false } catch { sat = false }
      if (sat) klar.add(noegle(saet))
      return sat
    }))
    if (svar.includes(false)) ok = false
    gemmer.delete(sessionId)
    if (ok) { gemt.add(sessionId); fejlet.delete(sessionId); skrevet.delete(sessionId) } else fejlet.add(sessionId)
    onChange()
    return ok
  }
  return {
    tryk(sessionId, saet) {
      if (!sessionId || venter.has(sessionId) || gemmer.has(sessionId) || !Array.isArray(saet) || saet.length === 0) return false
      const timer = timers.setTimeout(() => { void udfoer(sessionId) }, ventetid)
      venter.set(sessionId, { saet, timer })
      gemt.delete(sessionId); fejlet.delete(sessionId)
      onChange()
      return true
    },
    fortryd(sessionId) {
      const job = venter.get(sessionId)
      if (!job) return false
      timers.clearTimeout(job.timer)
      venter.delete(sessionId)
      onChange()
      return true
    },
    // Ordre 4231: er det gemte slettet igen (via Ret), glemmes "gemt", så visningen følger loggen. Ingen onChange: kaldes under tegning.
    glem(sessionId) {
      if (venter.has(sessionId) || gemmer.has(sessionId)) return false
      const fandtes = gemt.has(sessionId) || fejlet.has(sessionId)
      gemt.delete(sessionId); fejlet.delete(sessionId); skrevet.delete(sessionId)
      return fandtes
    },
    flush() { return Promise.all([...venter.keys()].map(udfoer)) },
    status(sessionId) {
      return venter.has(sessionId) ? 'venter' : gemmer.has(sessionId) ? 'gemmer' : gemt.has(sessionId) ? 'gemt' : fejlet.has(sessionId) ? 'fejl' : null
    },
  }
}
