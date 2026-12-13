import { pendingCoachNotes } from './coachNoteSignal.js'

import { dataEnoughEnabled, dataAllowed, dataMessage } from './dataEnough.mjs'
export function coachMessageTrack(message) {
  return (message?.category || 'besked') === 'teknik' ? 'teknik' : 'besked'
}

export function coachInboxEntryIntent(search = '') {
  const params = new URLSearchParams(search)
  const opensInbox = params.get('coach') === 'inbox'
  return {
    view: opensInbox ? 'inbox' : 'list',
    focusNext: opensInbox && params.get('focus') === 'next',
  }
}

export function coachInboxFocusDecision({
  requested = false,
  view = 'list',
  refreshing = false,
  refreshStatus = null,
  priorityItems = [],
} = {}) {
  if (!requested || view !== 'inbox' || refreshing || !refreshStatus) {
    return { ready: false, nextItem: null }
  }
  return {
    ready: true,
    // Mailens deep-link åbner en atlets profil; en automatiseringsfejl
    // (ordre 301) har ingen atlet, så første atlet-opgave vælges.
    nextItem: refreshStatus.kind === 'success' ? (priorityItems.find(item => item != null && item.kind !== 'automation') || null) : null,
  }
}

export function summarizeCoachMessages(messages, { noteSignalEnabled = false } = {}) {
  const unreadCounts = {}
  const unreadByTrack = {}
  const latestByTrack = {}
  // Ordre 3993: badgen tæller kun atletbeskeder efter coachens seneste svar, som forsiden og tråden.
  // Samme regel som ubesvaredeBeskeder i entropi2/coach/ulaesteEnTaelling.mjs (harnesserne tillader ingen ny import her; prøven holder dem ens).
  const tid = m => { const t = Date.parse(m?.created_at); return Number.isFinite(t) ? t : null }
  const sidsteSvar = new Map()
  for (const m of messages || []) if (m?.sender_role === 'coach' && m.athlete_id) sidsteSvar.set(m.athlete_id, Math.max(sidsteSvar.get(m.athlete_id) ?? -Infinity, tid(m) ?? -Infinity))
  const efterSvar = m => (tid(m) ?? Infinity) > (sidsteSvar.get(m.athlete_id) ?? -Infinity)

  for (const message of messages || []) {
    if (!message?.athlete_id) continue
    const track = coachMessageTrack(message)
    const latest = (latestByTrack[message.athlete_id] ??= {})
    if (!latest[track]) latest[track] = message
    if (message.sender_role !== 'athlete' || message.read_by_coach || !efterSvar(message)) continue

    unreadCounts[message.athlete_id] = (unreadCounts[message.athlete_id] || 0) + 1
    const byTrack = (unreadByTrack[message.athlete_id] ??= { teknik: 0, besked: 0 })
    byTrack[track]++
  }

  return { unreadCounts, unreadByTrack, latestByTrack,
    ...(noteSignalEnabled === true ? { pendingByTrack: pendingCoachNotes(messages) } : {}),
  }
}

export function filterDraftVideoReviews(analyses) {
  return (analyses || []).filter(item => item?.id && item?.athlete_id && item.status === 'draft')
}

function stableSignalValue(value) {
  if (Array.isArray(value)) return value.map(stableSignalValue)
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((result, key) => {
      result[key] = stableSignalValue(value[key])
      return result
    }, {})
  }
  return value
}

export function trainingSignalFingerprint(signal) {
  return JSON.stringify(stableSignalValue({
    severity: signal.o_severity,
    metrics: signal.o_metrics || {},
  }))
}

export function filterOpenTrainingSignals(signals, actions, now = Date.now()) {
  const rank = { alert: 0, context: 1 }
  const candidates = (signals || []).map(item => {
    if (!dataEnoughEnabled() || !item) return item
    const id = ({ rpe_drift: 'D16', data_conflict: 'D16', stagnation: 'D27', dropout: 'D40', missed_sessions: 'D40' })[item.o_detector]
    if (!id || dataAllowed(id, item.data_evidence)) return item
    return { ...item, o_headline: 'Grundlag for træningssignal afventer kontrol', o_detail: dataMessage(id), o_metrics: { data_status: 'undocumented' } }
  })
    .filter(item => item?.o_athlete_id && (item.o_severity === 'alert' || item.o_severity === 'context'))
    .sort((left, right) => (rank[left.o_severity] - rank[right.o_severity]) ||
      (left.o_athlete_name || '').localeCompare(right.o_athlete_name || '', 'da'))
  const actionBySignal = new Map((actions || []).map(action =>
    [`${action.athlete_id}:${action.detector}`, action]))

  return candidates.filter(signal => {
    const action = actionBySignal.get(`${signal.o_athlete_id}:${signal.o_detector}`)
    if (!action) return true
    if (action.snoozed_until && new Date(action.snoozed_until).getTime() > now) return false
    return action.signal_fingerprint !== trainingSignalFingerprint(signal)
  })
}

export function createSingleFlightRunner() {
  let inFlight = null
  return run => {
    if (inFlight) return inFlight
    const request = (async () => run())()
    inFlight = request.finally(() => { inFlight = null })
    return inFlight
  }
}

export function summarizeRefreshResults(results, refreshedAt = Date.now()) {
  const settled = Array.isArray(results) ? results : []
  const completed = settled.filter(result =>
    result?.status === 'fulfilled' && result.value === true).length

  return {
    kind: settled.length > 0 && completed === settled.length ? 'success' : 'partial',
    ...(dataEnoughEnabled() ? { allSourcesConfirmed: settled.length > 0 && completed === settled.length } : {}),
    completed,
    total: settled.length,
    refreshedAt,
  }
}

export function coachInboxCompletionStatus({ priorityCount = 0, refreshStatus = null, hasError = false } = {}) {
  if (Number(priorityCount) > 0) return 'active'
  if (hasError || refreshStatus?.kind === 'partial') return 'unavailable'
  const refreshTime = new Date(refreshStatus?.refreshedAt)
  if (dataEnoughEnabled() && !dataAllowed('D76', { openCount: Number(priorityCount), allSourcesConfirmed: refreshStatus?.allSourcesConfirmed, refreshedAt: Number.isFinite(refreshTime.getTime()) ? refreshTime.toISOString() : null })) return 'loading'
  return refreshStatus?.kind === 'success' ? 'complete' : 'loading'
}

export function shouldCollapseCoachConversations({ isMobile = false, priorityCount = 0, conversationCount = 0, hasMessageError = false } = {}) {
  return Boolean(isMobile && Number(priorityCount) > 0 && Number(conversationCount) > 0 && !hasMessageError)
}

export function coachInboxLine(options = {}) {
  if (!dataEnoughEnabled()) return 'Alt er set lige nu'
  if (coachInboxCompletionStatus(options) !== 'complete') return dataMessage('D76')
  const time = new Date(options.refreshStatus.refreshedAt).toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' })
  return `Alt er set lige nu. Opdateret kl. ${time}`
}
