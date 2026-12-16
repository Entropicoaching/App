// Ordre 3190: Program i enkel visning. Atletens valg under Mig (enkelVisning.js) viser ugens pas som en ren liste;
// "Ret" åbner den almindelige Program-visning med passet foldet ud, og "Tilbage til enkel visning" går tilbage.
// Hjem sender "Ret" hertil med signalet i enkelVisning.js.
import { createElement as h, useEffect, useState } from 'react'
import EnkelUge from './EnkelUge.mjs'
import { programGem } from './enkelPas.mjs'
import { writeSessionRating } from '../home/homeSessionRating.mjs'
import { sendPasNoteTilCoach } from '../home/pasNoteTilCoach.mjs'
import { ugeLinje } from './enkelFremgang.mjs'
import { isEnkelVisning, laesRetSignal, kanGaaTilHjem, gaaTilHjem } from '../../enkelVisning.js'
import { programUge } from '../home/checkinAabnerUge.mjs'
import { homeCheckInScope } from '../home/homeCheckInModel.mjs'
import { loadSendStatus } from '../checkin/weeklySend.mjs'
import { homeStyles as s } from '../home/homeStyles.mjs'
import { tomBudskab } from '../home/AthleteHome.mjs'
import { today } from '../../athleteShared.js'
import { naesteUgeFraSignal, brugSignal, ugeDatoer } from './naesteUge3349.mjs'
import { readHomeLastSets } from '../home/homeLastSetRead.mjs'

// Ordre 3245: ugens sidste pas er klaret og check-in er ikke sendt: én linje med ét tryk til Hjems check-in.
export function checkinLinjeVises(props, storage) {
  try {
    if (!kanGaaTilHjem()) return false
    const athleteId = props.athlete?.id
    const now = typeof props.getNow === 'function' ? props.getNow() : props.now ?? new Date()
    const scope = homeCheckInScope({ enabled: true, athleteId, now, onHoliday: props.onHoliday, allWeeks: props.allWeeks })
    if (!scope || loadSendStatus(athleteId, scope.weekStart, storage)?.state === 'sent') return false
    return programUge({ ...props, enabled: true, athleteId, now })?.allDone === true
  } catch { return false }
}

// Ordre 4179: samme opvarmningshjælper som Program (4168, lagt i hukommelsen af opvarmningBlok.mjs). Opvarmningen flyttes
// til session.opvarmning, så EnkelUge viser den som én blok øverst og "Pas lavet", ugelinjen og check-in ikke tæller den.
// Den fulde visning får programmet uændret. Uden hjælperen er alt som før.
function medOpvarmning(props) {
  const opv = globalThis.__entropiOpvarmning4168
  if (typeof opv?.withWarmupBlocks !== 'function') return props
  const delt = opv.withWarmupBlocks({ enabled: true, allWeeks: props.allWeeks, currentWeek: props.currentWeek })
  return delt.allWeeks === props.allWeeks && delt.currentWeek === props.currentWeek ? props : { ...props, allWeeks: delt.allWeeks, currentWeek: delt.currentWeek }
}

export default function ProgramEnkel({ Fuld, props: fuldProps, storage, sessionStorage: retLager }) {
  const props = medOpvarmning(fuldProps)
  const enkel = props.readOnly !== true && typeof props.logSet === 'function' && isEnkelVisning(props.athlete ?? null, storage)
  const [retId] = useState(() => enkel ? laesRetSignal(retLager) : null)
  const [fuld, setFuld] = useState(retId !== null)
  // Ordre 4286: kom atleten fra Hjems "Ret", går "Tilbage til enkel visning" tilbage til Hjem; "Ret" i Programs egen liste går til listen.
  const [fraHjem, setFraHjem] = useState(retId !== null)
  // Ordre 3349: "Se ugen" fra Hjem viser næste uge her; signalet fjernes ved mount, og "Tilbage til denne uge" viser den aktive uge.
  const [naeste, setNaeste] = useState(() => enkel && retId === null ? naesteUgeFraSignal(props.allWeeks, props.currentWeek, retLager) : null)
  const open = sessionId => {
    const gi = Array.isArray(props.allWeeks) ? props.allWeeks.findIndex(w => w?.id === props.currentWeek?.id) : -1
    if (gi >= 0) props.setViewingWeekIdx?.(gi)
    const session = props.currentWeek?.sessions?.find(se => String(se?.id) === String(sessionId))
    if (session) props.setProgOpenSession?.(session.id)
  }
  useEffect(() => { if (retId !== null) open(retId); if (enkel) brugSignal(retLager) }, [])
  // Ordre 4320: top set-linjen (4300) også her, med Hjems opslag af seneste sæt (2072); kun svaret for den viste atlet bruges.
  const athleteId = props.athlete?.id
  const [lastSets, setLastSets] = useState(null)
  const lastSetsRead = props.readHomeLastSets ?? readHomeLastSets
  useEffect(() => {
    if (!enkel || !athleteId) return
    let active = true
    Promise.resolve().then(() => lastSetsRead({ athleteId })).then(
      map => { if (active) setLastSets({ athleteId, map: map && typeof map === 'object' ? map : {} }) }, () => {})
    return () => { active = false }
  }, [enkel, athleteId, lastSetsRead])
  const topSetHistorik = lastSets != null && lastSets.athleteId === athleteId ? lastSets.map : undefined
  if (!enkel) return h(Fuld, fuldProps)
  if (fuld) return h('div', { 'data-enkel-ret-visning': '' },
    h('button', { type: 'button', style: { ...s.link, padding: '0 16px', boxSizing: 'border-box' }, 'data-enkel-tilbage': '',
      onClick: () => { setFuld(false); if (fraHjem && kanGaaTilHjem()) gaaTilHjem() } }, 'Tilbage til enkel visning'),
    h(Fuld, fuldProps))
  if (naeste) return h('div', { 'data-enkel-naeste-uge': '' },
    h('p', { 'data-enkel-uge-datoer': '', style: { ...s.text, padding: '16px 16px 0', margin: 0 } }, `Næste uge: ${ugeDatoer(naeste)}`),
    h('button', { type: 'button', style: { ...s.link, padding: '0 16px', boxSizing: 'border-box' }, 'data-enkel-tilbage-uge': '',
      onClick: () => setNaeste(null) }, 'Tilbage til denne uge'),
    h(EnkelUge, { week: naeste, exerciseLogs: [], parsePlannedRpe: props.parsePlannedRpe, allWeeks: props.allWeeks, getNow: props.getNow, now: props.now,
      readOnly: true }))
  const checkin = checkinLinjeVises(props, storage)
  // Ordre 3303: samme ferieregel som AthleteView (onHoliday) og samme fejltekst som Hjem; Hent igen henter programmet igen.
  const athlete = props.athlete
  const paaFerie = athlete?.status === 'ferie' && (!athlete.vacation_until || athlete.vacation_until >= today())
  const hentIgen = props.programError && typeof props.fetchProgram === 'function' ? () => props.fetchProgram(athlete.id) : undefined
  return h(EnkelUge, { tomBudskab: paaFerie ? tomBudskab('holiday', athlete) : null,
    tomTekst: props.programError ? 'Programmet kunne ikke hentes. Tjek din forbindelse og prøv igen.' : undefined, hentIgen,
    checkinLinje: checkin ? gaaTilHjem : undefined, week: props.currentWeek, exerciseLogs: props.exerciseLogs, exerciseHistory: props.exerciseHistory, parsePlannedRpe: props.parsePlannedRpe,
    allWeeks: props.allWeeks, getNow: props.getNow, now: props.now, topSetHistorik,
    ugeLinje: paaFerie ? null : ugeLinje({ ...props, now: props.now ?? props.getNow?.() ?? new Date() }),
    gem: programGem(props.logSet), skipSet: props.skipSet,
    // Ordre 3327: samme regel som Hjem (HomeSession rateSession): saveFeedback vinder, ellers homeSessionRating. Ikke coachens egen træning.
    // Ordre 4253: saveFeedback (saetSkrivning) sender selv noten til coachen; den egne skriver sender den her, når vurderingen er gemt.
    vurder: props.coachOwnTraining === true ? undefined : (id, rating, comment) => typeof props.saveFeedback === 'function'
      ? props.saveFeedback(id, { rating, comment: comment || null }) : writeSessionRating({ sessionId: id, rating, comment, athleteId: props.athlete?.id }).then(ok => {
        if (ok === true) sendPasNoteTilCoach({ athleteId: props.athlete?.id, sessionId: id, rating, note: comment,
          title: (props.currentWeek?.sessions || []).find(s => String(s?.id) === String(id))?.title }).catch(() => {})
        return ok
      }),
    onRet: sessionId => { open(sessionId); setFraHjem(false); setFuld(true) } })
}
