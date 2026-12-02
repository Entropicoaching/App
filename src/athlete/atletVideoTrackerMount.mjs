// ORDRE 2820: indgangen fra VideoFeedbackPlayback.jsx. Egen rod i kortets sektion, fjernes igen, når kortet lukkes.
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { AtletVideoTracker } from './AtletVideoTracker.jsx'

export function mountAtletVideoTracker(element, { analysisId }) {
  const root = createRoot(element)
  root.render(createElement(AtletVideoTracker, { analysisId }))
  return () => root.unmount()
}
