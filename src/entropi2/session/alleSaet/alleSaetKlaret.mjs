// Ordre 4234 (Marc 15. dec.: "jeg kunne også godt tænke mig jeg kan klikke en helt øvelse af på en gang"):
// "Alle sæt klaret" logger øvelsens ikke-loggede sæt med planens kg, reps og planlagte RPE gennem den almindelige
// sætskriver, så de virker uden net som et sæt logget i hånden (4155).
// Ordre 4391 (Marc 17. dec.: "der er en fortryd og det tager lidt tid"): sættene logges i selve trykket, uden
// ventetid. Fortryd står bagefter i 10 sekunder og sletter de netop loggede sæt igen; den blokerer intet andet.
import { planlagteSaet } from '../../enkel/enkelPas.mjs'
import { planKg } from '../../../planKg.mjs'
import { antalOrd } from '../../antalOrd.mjs'

export const ALLE_SAET_SEKUNDER = 10
export const noegle = exerciseId => `alle:${exerciseId}`

// Øvelsens sæt, der mangler en række (logget, i kø eller sprunget over), med planens tal.
export const alleSaetForOevelse = (ex, exerciseLogs, parsePlannedRpe) => ex?.id
  ? planlagteSaet({ exercises: [ex] }, exerciseLogs, parsePlannedRpe) : []

// "3 sæt: 80 kg × 4 · RPE 8"; uden planvægt kun reps.
export function alleSaetLinje(saet) {
  if (!Array.isArray(saet) || saet.length === 0) return ''
  const { weight, reps, rpe } = saet[0].input
  const tal = `${weight === '' ? '' : `${planKg(weight)} kg × `}${reps}${weight === '' ? ` ${antalOrd(Number(reps), 'gentagelse', 'gentagelser')}` : ''}`
  return `${saet.length} sæt: ${tal}${rpe === '' ? '' : ` · RPE ${planKg(rpe)}`}`
}

// Sættene står som logget fra trykket ("gemmer" er kun skriveren i baggrunden), så teksten er den samme.
export function alleSaetBesked(status, navn, saet) {
  const linje = alleSaetLinje(saet)
  if (status === 'gemmer' || status === 'gemt') return `Logget i ${navn}, ${linje}.`
  if (status === 'fejl') return `${navn}: ikke alle sæt blev gemt. Tryk "Alle sæt klaret" igen.`
  return ''
}

// gem(saet) er værtens sætskriver og kaldes for alle sæt i selve trykket, i rækkefølge; værten skriver dem bag
// hinanden i baggrunden (passets kø, ordre 3086). findes(saet) fortæller, om sættet allerede har en række (fx logget
// i hånden), så planens tal aldrig skriver oven i atletens egne. traek(saet) trækker de sæt tilbage, værten endnu
// ikke har sendt, og svarer med dem; slet(saet) sletter et sæt, der er (eller kan være) skrevet, også i telefonens kø.
export function lavAlleSaetKlaret({ gem, slet = async () => false, traek = () => [], findes = () => false,
  fortrydTid = ALLE_SAET_SEKUNDER * 1000, timers = globalThis, onChange = () => {} } = {}) {
  const jobs = new Map(), fortryder = new Map()
  const skift = (id, job) => { if (jobs.get(id) === job) onChange() }
  return {
    tryk(ex, saet, navn = ex?.name) {
      if (!ex?.id || !Array.isArray(saet) || saet.length === 0 || fortryder.has(ex.id)) return false
      const gl = jobs.get(ex.id)
      if (gl && (gl.status === 'gemmer' || gl.fortrydbar)) return false
      const job = { navn: navn || 'Øvelsen', saet, status: 'gemmer', fortrydbar: true }
      jobs.delete(ex.id); jobs.set(ex.id, job)
      job.svar = saet.map(s => {
        if (findes(s)) return Promise.resolve('fandtes')
        try { return Promise.resolve(gem(s)).then(r => r, () => false) } catch { return Promise.resolve(false) }
      })
      job.timer = timers.setTimeout(() => { job.fortrydbar = false; skift(ex.id, job) }, fortrydTid)
      job.faerdig = Promise.all(job.svar).then(svar => {
        if (job.status !== 'gemmer') return
        job.status = svar.every(r => r !== false) ? 'gemt' : 'fejl'
        skift(ex.id, job)
      })
      onChange()
      return true
    },
    // Fortryd i de 10 sekunder: sæt, der ikke er sendt endnu, sendes aldrig; de andre slettes, når deres skrivning
    // er færdig, så en sletning aldrig løber forbi sin egen skrivning.
    fortryd(exerciseId) {
      const job = jobs.get(exerciseId)
      if (!job?.fortrydbar) return false
      timers.clearTimeout?.(job.timer)
      job.fortrydbar = false; job.status = 'fortrudt'; jobs.delete(exerciseId)
      const egne = job.saet.filter((s, i) => job.svar[i] !== 'fandtes')
      const usendte = new Set(traek(egne) || [])
      job.fortrudt = (async () => {
        let ok = true
        for (let i = 0; i < job.saet.length; i++) {
          if (usendte.has(job.saet[i])) continue
          const r = await job.svar[i]
          if (r === 'fandtes') continue
          try { if (await slet(job.saet[i], r) === false) ok = false } catch { ok = false }
        }
        return ok
      })()
      // Et nyt tryk på samme øvelse venter, til sletningen er færdig, så den aldrig rammer de nye sæt.
      fortryder.set(exerciseId, job.fortrudt)
      job.fortrudt.finally(() => { if (fortryder.get(exerciseId) === job.fortrudt) { fortryder.delete(exerciseId); onChange() } })
      onChange()
      return job.fortrudt
    },
    status: exerciseId => fortryder.has(exerciseId) ? 'fortrydes' : jobs.get(exerciseId)?.status ?? null,
    fortrydbar: exerciseId => jobs.get(exerciseId)?.fortrydbar === true,
    // Seneste tryk for øvelsen: status og tekst om, hvad der blev logget.
    besked(exerciseId) {
      const job = jobs.get(exerciseId)
      return job ? { status: job.status, fortrydbar: job.fortrydbar, tekst: alleSaetBesked(job.status, job.navn, job.saet), antal: job.saet.length } : null
    },
    // Den nyeste øvelse med en besked, så passet kan vise den, også når det er gået videre til næste øvelse.
    senesteId() { return [...jobs.keys()].pop() ?? null },
  }
}
