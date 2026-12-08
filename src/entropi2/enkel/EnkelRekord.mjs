import { createElement as h, useEffect, useState } from 'react'
import { HomeRecordCard } from '../home/AthleteHome.mjs'
import { useHomeRecordSnapshot, recordFor } from '../home/homeRecordHook.mjs'

// Ordre 3336: Enkel visning viser samme "Ny rekord" som fuld Hjem (samme læsning, samme 3 dages udløb).
// Kun atletens egne logs, kun læsning; ingen rekord giver intet kort.
export default function EnkelRekord(props) {
  const [, setTick] = useState(0)
  const snapshot = useHomeRecordSnapshot({ ...props,
    sessionReadOnly: typeof props.onLogSet !== 'function' && typeof props.setLogInputs !== 'function' })
  useEffect(() => {
    const id = setInterval(() => setTick(n => n + 1), 30000)
    return () => clearInterval(id)
  }, [])
  const record = recordFor(snapshot, props.now ?? (props.getNow ?? (() => new Date()))())
  return record ? h(HomeRecordCard, { record }) : null
}
