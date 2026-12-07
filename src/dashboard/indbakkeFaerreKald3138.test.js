// Entropi 2-kobling runde 7: indbakkeopdateringen fornyer coachskærmens kalender, fremdrift og
// aktivitet med flaget tændt, også med en tom atletliste. Faktisk lavLaesninger med den syntetiske
// database fra testLoader, faktisk kontekst og faktisk coachmodel.
import './testLoader.mjs'
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { state, supabase } from './synthetic.mjs'
supabase.rpc = () => Promise.resolve({ data: [], error: null }) // synthetic har kun from()
import { entropi2CalendarRead, entropi2ReadContext, entropi2ReadGate } from '../entropi2/coachReadContext.mjs'
import { entropi2MessageSummary } from '../entropi2/coachMessageSummary.mjs'
import { coachHomeModel } from '../entropi2/coach/coachModel.mjs'
import { morningDay } from './coachMorningSource.mjs'
// testLoader erstatter læserens hjælpere fra coachInboxState med kastende stubbe; her bruges de faktiske.
registerHooks({ resolve(specifier, context, next) {
  if (['../coachInboxState.js', '../automationAlerts.js', '../saetSmerte.js'].includes(specifier) && context.parentURL?.endsWith('/laesninger.js'))
    return { url: new URL(specifier, import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { lavLaesninger } = await import('./laesninger.js')

const session = { user: { id: 'syn-coach' } }
const a = { id: 'syn-a', name: 'Syntetisk A' }
const noop = () => {}
function reader(athletes = [a]) {
  state.calls.length = 0; state.responses.length = 0
  for (let i = 0; i < 400; i++) state.responses.push({ data: [] })
  const captured = { status: {}, morning: {} }
  const setters = Object.fromEntries(['setTodayData', 'setVideoReviewQueue', 'setVideoReviewQueueError', 'setTrainingSignals',
    'setTrainingSignalsError', 'setAutomationAlerts', 'setAutomationAlertsError', 'setCoachBriefingSeen', 'setUnreadCounts',
    'setUnreadByTrack', 'setLatestByTrack', 'setPendingByTrack', 'setMessageInboxError', 'setInboxRefreshStatus',
    'setAthleteCurrentWeek', 'setAthleteWeekCompletion', 'setAthleteLastLogs', 'setWeeklyActivity', 'setInboxRefreshing', 'setCalendarWeeks'].map(name => [name, noop]))
  return lavLaesninger({ ...setters, session, coachActions: true, coachMorning: true, entropi2CalendarRead, entropi2ReadGate,
    inboxRefreshRunnerRef: { current: fn => fn() }, videoCoachAthletesRef: { current: athletes },
    setCoachActionsStatus: fn => { captured.status = fn(captured.status) },
    setCoachMorningData: fn => { captured.morning = fn(captured.morning) } })
}

// Ordre 3138: skiftet forside/Indbakke genlæser ikke grundlaget, når sidste fuldførte opdatering er under 30 s gammel.
test('3138: skift til Indbakke inden for 30 s åbner uden nye kald; efter 30 s læses igen', async () => {
  const handlers = reader()
  const nu = Date.now()
  const klokke = mock.method(Date, 'now', () => nu)
  try {
    await handlers.refreshCoachInbox()
    assert.ok(state.calls.length > 0, 'første opdatering læser')
    assert.equal(handlers.refreshCoachInbox.frisk([a.id]), true)
    assert.equal(handlers.refreshCoachInbox.frisk([a.id, 'syn-b']), false, 'andre atleter er ikke friske')
    const foer = state.calls.length
    await handlers.refreshCoachInbox({ hvisFrisk: true })
    assert.equal(state.calls.length - foer, 0, 'skiftet koster 0 kald')
    await handlers.refreshCoachInbox()
    assert.ok(state.calls.length - foer > 5, 'et almindeligt kald (fokus, interval, tryk) læser altid')
    klokke.mock.mockImplementation(() => nu + 31000)
    const foer2 = state.calls.length
    await handlers.refreshCoachInbox({ hvisFrisk: true })
    assert.ok(state.calls.length - foer2 > 5, 'efter 30 s læses igen')
  } finally { klokke.mock.restore() }
})
