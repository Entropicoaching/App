// Ordre 4234 (Marc 15. dec.: "jeg kunne også godt tænke mig jeg kan klikke en helt øvelse af på en gang"):
// "Alle sæt klaret" logger øvelsens ikke-loggede sæt med planens kg, reps og planlagte RPE. Samme regel og
// samme 10 sekunders fortryd som "Pas lavet" (enkelPas.mjs): intet skrives, før ventetiden er gået, og sættene
// går gennem den almindelige sætskriver, så de virker uden net som et sæt logget i hånden (4155).
import { planlagteSaet, lavPasLavet } from '../../enkel/enkelPas.mjs'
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

export function alleSaetBesked(status, navn, saet) {
  const linje = alleSaetLinje(saet)
  if (status === 'venter') return `Logger ${navn}, ${linje}. Du kan fortryde i ${ALLE_SAET_SEKUNDER} sekunder.`
  if (status === 'gemmer') return `Gemmer ${navn}, ${linje}.`
  if (status === 'gemt') return `Logget i ${navn}, ${linje}.`
  if (status === 'fejl') return `${navn}: ikke alle sæt blev gemt. Tryk "Alle sæt klaret" igen.`
  return ''
}

// gem(saet) er værtens sætskriver; findes(saet) fortæller, om sættet har fået en række i mellemtiden
// (fx logget i hånden under ventetiden), så planens tal aldrig skriver oven i atletens egne.
export function lavAlleSaetKlaret({ gem, findes = () => false, ventetid = ALLE_SAET_SEKUNDER * 1000, timers = globalThis, onChange = () => {} } = {}) {
  const sidste = new Map()
  // Sættene skrives ét ad gangen i rækkefølge, som når atleten godkender dem i hånden: værtens skriver
  // læser sine rækker ved kaldet, og parallelle kald fra samme øjebliksbillede tabte sæt (målt i mock).
  let kaede = Promise.resolve()
  const enAfGangen = saet => {
    // Et kort ophold før hvert sæt lader værten tegne det forrige sæt ind, før det næste skrives.
    const svar = kaede.then(() => new Promise(r => globalThis.setTimeout(r, 0))).then(() => findes(saet) ? true : gem(saet))
    kaede = svar.then(() => {}, () => {})
    return svar
  }
  const ctl = lavPasLavet({ ventetid, timers, onChange, gem: enAfGangen })
  return {
    tryk(ex, saet, navn = ex?.name) {
      if (!ex?.id || !Array.isArray(saet) || saet.length === 0) return false
      // Beskeden ligger klar, før ctl.tryk kalder onChange og passet tegnes igen.
      const foer = sidste.get(ex.id)
      sidste.delete(ex.id); sidste.set(ex.id, { navn: navn || 'Øvelsen', saet })
      if (ctl.tryk(noegle(ex.id), saet)) return true
      sidste.delete(ex.id); if (foer) sidste.set(ex.id, foer)
      return false
    },
    fortryd(exerciseId) {
      if (!ctl.fortryd(noegle(exerciseId))) return false
      sidste.delete(exerciseId); onChange()
      return true
    },
    flush: () => ctl.flush(),
    status: exerciseId => ctl.status(noegle(exerciseId)),
    // Seneste tryk for øvelsen: status og tekst om, hvad der blev (eller bliver) logget.
    besked(exerciseId) {
      const job = sidste.get(exerciseId), status = ctl.status(noegle(exerciseId))
      return job && status ? { status, tekst: alleSaetBesked(status, job.navn, job.saet), antal: job.saet.length } : null
    },
    // Den nyeste øvelse med en besked, så passet kan vise den, også når det er gået videre til næste øvelse.
    senesteId() { return [...sidste.keys()].filter(id => ctl.status(noegle(id))).pop() ?? null },
  }
}
