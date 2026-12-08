// Ordre 3190: Program i enkel visning. Atletens valg under Mig (enkelVisning.js) viser ugens pas som en ren liste;
// "Ret" åbner den almindelige Program-visning med passet foldet ud, og "Tilbage til enkel visning" går tilbage.
// Hjem sender "Ret" hertil med signalet i enkelVisning.js.
import { createElement as h, useEffect, useState } from 'react'
import EnkelUge from './EnkelUge.mjs'
import { programGem } from './enkelPas.mjs'
import { isEnkelVisning, laesRetSignal, kanGaaTilHjem, gaaTilHjem } from '../../enkelVisning.js'
import { programUge } from '../home/checkinAabnerUge.mjs'
import { homeCheckInScope } from '../home/homeCheckInModel.mjs'
import { loadSendStatus } from '../checkin/weeklySend.mjs'
import { homeStyles as s } from '../home/homeStyles.mjs'

// Ordre 3245: ugens sidste pas er klaret og check-in er ikke sendt: én linje med ét tryk til Hjems check-in.
export function checkinLinjeVises(props, storage) {
  try {
    if (!kanGaaTilHjem()) return false
    const athleteId = props.athlete?.id
    const now = typeof props.getNow === 'function' ? props.getNow() : props.now ?? new Date()
    const scope = homeCheckInScope({ enabled: true, athleteId, now, onHoliday: props.onHoliday })
    if (!scope || loadSendStatus(athleteId, scope.weekStart, storage)?.state === 'sent') return false
    return programUge({ ...props, enabled: true, athleteId, now })?.allDone === true
  } catch { return false }
}

export default function ProgramEnkel({ Fuld, props, storage, sessionStorage: retLager }) {
  const enkel = props.readOnly !== true && typeof props.logSet === 'function' && isEnkelVisning(props.athlete?.id, storage)
  const [retId] = useState(() => enkel ? laesRetSignal(retLager) : null)
  const [fuld, setFuld] = useState(retId !== null)
  const open = sessionId => {
    const gi = Array.isArray(props.allWeeks) ? props.allWeeks.findIndex(w => w?.id === props.currentWeek?.id) : -1
    if (gi >= 0) props.setViewingWeekIdx?.(gi)
    const session = props.currentWeek?.sessions?.find(se => String(se?.id) === String(sessionId))
    if (session) props.setProgOpenSession?.(session.id)
  }
  useEffect(() => { if (retId !== null) open(retId) }, [])
  if (!enkel) return h(Fuld, props)
  if (fuld) return h('div', { 'data-enkel-ret-visning': '' },
    h('button', { type: 'button', style: { ...s.link, padding: '0 16px', boxSizing: 'border-box' }, 'data-enkel-tilbage': '',
      onClick: () => setFuld(false) }, 'Tilbage til enkel visning'),
    h(Fuld, props))
  const checkin = checkinLinjeVises(props, storage)
  return h(EnkelUge, { checkinLinje: checkin ? gaaTilHjem : undefined, week: props.currentWeek, exerciseLogs: props.exerciseLogs, parsePlannedRpe: props.parsePlannedRpe,
    allWeeks: props.allWeeks, getNow: props.getNow, now: props.now,
    gem: programGem(props.logSet),
    onRet: sessionId => { open(sessionId); setFuld(true) } })
}
