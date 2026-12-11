// Ordre 3347: Hjems check-in-kort (HomeCheckIn) med friendlyReminders i enkel visning; samme betingelser og tekst som fuld Hjem.
import { createElement as h } from 'react'
import HomeCheckIn from '../home/HomeCheckIn.mjs'

export default function EnkelCheckinPaamindelse(props = {}) {
  const now = props.now ?? props.getNow?.() ?? new Date()
  return h(HomeCheckIn, { enabled: true, athleteId: props.athlete?.id, now, onHoliday: props.onHoliday, allWeeks: props.allWeeks, storage: props.storage,
    sendEnabled: props.checkinSend !== false, client: props.u5Client })
}
