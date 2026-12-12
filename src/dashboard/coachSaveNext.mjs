// Kun aktiveret ved eksplicit kodevalg. Ingen storage eller URL-overstyring.
export const COACH_SAVE_NEXT_ENABLED = true

export function canonicalFeedback(value) {
  const canonical = item => Array.isArray(item) ? item.map(canonical)
    : item && typeof item === 'object' ? Object.fromEntries(
      Object.keys(item).sort().map(key => [key, canonical(item[key])])) : item
  return JSON.stringify(canonical(value))
}

export function inboxReplyMatches(scope, kind = scope?.item?.kind) {
  if (!scope || scope.view !== 'profile' || scope.returnView !== 'inbox' ||
      !scope.key || scope.item?.key !== scope.key || !scope.athleteId) return false
  if (kind === 'message') return scope.item.kind === kind && scope.activeTab === 'beskeder' &&
    scope.key === `message-${scope.athleteId}-${scope.track}`
  return kind === 'video' && scope.item.kind === kind && scope.activeTab === 'analyse' &&
    scope.key === `video-${scope.analysisId}`
}

// Køens eksisterende rækkefølge bevares. Kun svarbare opgaver indgår.
export function nextInboxReply(items, currentKey, completed = new Set()) {
  return (items || []).find(item => item?.key && item.key !== currentKey &&
    !completed.has(item.key) && item.athlete?.id &&
    (item.kind === 'message' || item.kind === 'video')) || null
}

// 3918: fjernede rækker (3914, localStorage pr. coach, aftryk createdAt|count|grund) må ikke komme tilbage som "næste".
// Aftrykket sammenlignes uden grund; skifter tidspunkt eller antal, er det nyt og vises igen. Ingen imports (lukket graf):
// nøglen er den samme som i entropi2/coach/coachFjern.mjs.
function laesFjernet(coachId, storage) {
  if (typeof coachId !== 'string' || !coachId) return {}
  try {
    const raw = (storage ?? (typeof window !== 'undefined' ? window.localStorage : null))?.getItem('entropi2:coach-fjernet:' + coachId)
    const data = raw ? JSON.parse(raw) : {}
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {}
  } catch { return {} }
}
const tidspunkt = item => {
  const time = Date.parse(item?.createdAt ?? item?.video?.created_at ?? item?.video?.analyzed_at ?? '')
  return Number.isFinite(time) ? time : null
}
// Køen til "Gem og næste": uden fjernede rækker. Efter en video kommer den ældste ventende video (ukendt tid sidst, ellers køens rækkefølge).
export function saveNextItems(items, coachId, currentKind, storage) {
  const fjernet = laesFjernet(coachId, storage)
  const open = (items || []).filter(item => {
    const mark = item?.key ? fjernet[item.key] : null
    return typeof mark !== 'string' || !mark.startsWith(`${item.createdAt ?? ''}|${item.count ?? ''}|`)
  })
  if (currentKind !== 'video') return open
  return open.map((item, index) => ({ item, index, time: item?.kind === 'video' ? tidspunkt(item) : null }))
    .sort((a, b) => (a.item?.kind === 'video') !== (b.item?.kind === 'video') ? (a.item?.kind === 'video' ? -1 : 1)
      : a.time === b.time ? a.index - b.index : a.time === null ? 1 : b.time === null ? -1 : a.time - b.time)
    .map(entry => entry.item)
}

export function createInboxSaveNext({ enabled = COACH_SAVE_NEXT_ENABLED, coachId, storage, scopeRef, run,
  persist, open, complete, setBusy, setError }) {
  return async (kind, text) => {
    const start = scopeRef.current
    if (enabled !== true || run.busy || !inboxReplyMatches(start, kind) ||
        run.completed.has(start.key)) return false
    if (typeof text !== 'string' || !text.trim()) {
      setError('Skriv et svar før du gemmer.')
      return false
    }
    run.busy = true
    setBusy(true)
    setError(null)
    const stillHere = () => {
      const now = scopeRef.current
      return inboxReplyMatches(now, kind) && now.key === start.key &&
        now.visitId === start.visitId && now.athleteId === start.athleteId && now.track === start.track &&
        now.analysisId === start.analysisId
    }
    try {
      // Handlere skal bekræfte en persisteret række. Undefined er aldrig succes.
      if (await persist(kind) !== true) {
        if (stillHere()) setError('Svaret kunne ikke bekræftes gemt. Dit svar er bevaret.')
        return false
      }
      run.completed.add(start.key)
      if (!stillHere()) return true
      const next = nextInboxReply(saveNextItems(scopeRef.current.items, coachId, kind, storage), start.key, run.completed)
      if (next) open(next)
      else complete()
      return true
    } catch {
      if (stillHere()) setError('Svaret kunne ikke gemmes. Dit svar er bevaret.')
      return false
    } finally {
      run.busy = false
      setBusy(false)
    }
  }
}
