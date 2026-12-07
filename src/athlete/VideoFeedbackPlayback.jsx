import { createElement, useEffect, useRef } from 'react'
import { atletTrackerFlag, mountFeedbackPlayback } from './videoFeedbackPlayback.mjs'

export function VideoFeedbackPlayback({ athleteId, analysisId, status, sendReply }) {
  const root = useRef(null)
  const sender = useRef(sendReply)
  sender.current = sendReply
  // ORDRE 2820: med atletens tracker-afbryder hentes server-afspilningen først ved brug (ingen ny statisk import,
  // samme hooks som før, så de lukkede prøve-loadere er uændrede).
  const tracker = atletTrackerFlag()
  useEffect(() => {
    if (!root.current) return undefined
    if (tracker) {
      let unmount = null, alive = true
      import('./atletVideoTrackerMount.mjs').then(mod => { if (alive && root.current) unmount = mod.mountAtletVideoTracker(root.current, { analysisId, status }) }, () => {})
      return () => { alive = false; unmount?.() }
    }
    return mountFeedbackPlayback(root.current, { athleteId, analysisId }, { sendReply: sendReply ? (marker, text) => sender.current(marker, text) : undefined })
  }, [athleteId, analysisId, status, tracker])
  return createElement('section', { ref: root, 'aria-label': tracker ? 'Din video med stangbane' : 'Afspil markeringer' })
}
