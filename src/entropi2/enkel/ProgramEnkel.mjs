// Ordre 3190: Program i enkel visning. Atletens valg under Mig (enkelVisning.js) viser ugens pas som en ren liste;
// "Ret" åbner den almindelige Program-visning med passet foldet ud, og "Tilbage til enkel visning" går tilbage.
// Hjem sender "Ret" hertil med signalet i enkelVisning.js.
import { createElement as h, useEffect, useState } from 'react'
import EnkelUge from './EnkelUge.mjs'
import { programGem } from './enkelPas.mjs'
import { isEnkelVisning, laesRetSignal } from '../../enkelVisning.js'
import { homeStyles as s } from '../home/homeStyles.mjs'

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
  return h(EnkelUge, { week: props.currentWeek, exerciseLogs: props.exerciseLogs, parsePlannedRpe: props.parsePlannedRpe,
    gem: programGem(props.logSet),
    onRet: sessionId => { open(sessionId); setFuld(true) } })
}
