// Ordre 2921: forsidens linje "Trænede i går" og de rene hjælpere. Kun syntetiske atleter.
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { createElement as h } from 'react'
import { addCalendarDays } from '../../calendarDate.js'
import { productionFixture, day } from './coachProductionFixture.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { CoachView } from './CoachScreen.mjs'
import { traenedeIGaar, sidsteLog, kortDato } from './hvemTraenede2921.mjs'

const logOn = (id, daysAgo, extra = {}) => ({ id: `s-${id}-${daysAgo}`, athlete_id: id, logged_at: `${addCalendarDays(day, -daysAgo)}T10:00:00Z`, weight: 50, reps_completed: 5, ...extra })
const atleter = names => names.map((name, i) => ({ id: `a${i}`, name }))
const calm = [{ start_date: '2026-11-02', session_count: 3, exercise_count: 1 }, { start_date: '2026-11-09', session_count: 3, exercise_count: 1 }]
function build(athletes, rows, state = 'ready') {
  const p = productionFixture(), ids = athletes.map(a => a.id)
  p.athletes = athletes
  p.readContext = { ...p.readContext, athleteIds: ids }
  p.calendarWeeks = Object.fromEntries(ids.map(id => [id, calm]))
  p.coachActionsStatus = { calendar: 'ready', activity: { state, day, ids, rows } }
  p.coachMorningData = { messages: { state: 'ready', day, ids, rows: [] }, videos: { state: 'ready', day, ids, rows: [] } }
  p.coachNutrition = { ...p.coachNutrition, athleteIds: ids, rows: [], targets: [] }
  return p
}

test('rene hjælpere: navne i går, kun i går, sprungne sæt tæller ikke, og kort dato', () => {
  const a = atleter(['Syntetisk 1', 'Syntetisk 2', 'Syntetisk 3'])
  const r = [logOn('a0', 1), logOn('a1', 2), logOn('a2', 1, { skipped: true })]
  const t = traenedeIGaar({ athletes: a, rows: r, day, complete: true })
  assert.equal(t.text, 'Trænede i går: Syntetisk 1'); assert.equal(t.count, 1)
  assert.equal(traenedeIGaar({ athletes: a, rows: [logOn('a0', 0), logOn('a1', 1), logOn('a2', 1)], day, complete: true }).text, 'Trænede i går: Syntetisk 2 og Syntetisk 3')
  assert.equal(kortDato('2026-12-03'), '3. dec.'); assert.equal(kortDato('2026-05-21'), '21. maj'); assert.equal(kortDato('x'), null)
})

test('fire eller flere navne bliver på én linje med "og n til"', () => {
  const a = atleter(['A', 'B', 'C', 'D', 'E'])
  const t = traenedeIGaar({ athletes: a, rows: a.map(x => logOn(x.id, 1)), day, complete: true })
  assert.equal(t.text, 'Trænede i går: A, B, C og 2 andre'); assert.equal(t.count, 5)
  assert.equal(traenedeIGaar({ athletes: a, rows: a.slice(0, 4).map(x => logOn(x.id, 1)), day, complete: true }).text, 'Trænede i går: A, B, C og 1 til')
})

test('ingen trænede: "Ingen trænede i går" kun ved komplet læsning, ellers ingen linje (ikke en hviledag)', () => {
  const a = atleter(['A'])
  assert.equal(traenedeIGaar({ athletes: a, rows: [logOn('a0', 3)], day, complete: true }).text, 'Ingen trænede i går')
  assert.equal(traenedeIGaar({ athletes: a, rows: [logOn('a0', 3)], day, complete: false }), null)
  assert.equal(traenedeIGaar({ athletes: a, rows: [], day: 'nej', complete: true }), null)
})

test('sidste log: nyeste dato, sprungne sæt tæller ikke, tom liste siger intet logget, ikke hentet siger intet', () => {
  const rows = [{ athlete_id: 'w1', logged_at: '2026-11-02T10:00:00Z' }, { athlete_id: 'w1', logged_at: '2026-11-05T10:00:00Z', skipped: true }, { athlete_id: 'w1', logged_at: '2026-10-20T10:00:00Z' }, { athlete_id: 'w2', logged_at: '2026-11-09T10:00:00Z' }]
  assert.equal(sidsteLog({ rows, athleteId: 'w1', loaded: true }).text, 'Sidste log: 2. nov.')
  assert.equal(sidsteLog({ rows: [], athleteId: 'w1', loaded: true }).text, 'Intet logget endnu')
  assert.equal(sidsteLog({ rows, athleteId: 'w1', loaded: false }), null)
})

test('coachHomeModel og forsiden: linjen står i Kræver dig i dag, én linje, ingen ny række pr. atlet', () => {
  const a = atleter(['Syntetisk 1', 'Syntetisk 2'])
  const p = build(a, [logOn('a0', 1), logOn('a1', 2)])
  const m = coachHomeModel(p, day)
  assert.equal(m.traenede.text, 'Trænede i går: Syntetisk 1')
  const html = render(h(CoachView, { ...p, enabled: true, today: day }))
  assert.equal((html.match(/data-coach-traenede/g) || []).length, 1)
  assert.match(html, /Trænede i går: Syntetisk 1/)
})

test('ufuldstændig læsning uden fund giver ingen linje; afkortet læsning med fund viser fundet', () => {
  const a = atleter(['Syntetisk 1'])
  assert.equal(coachHomeModel(build(a, [logOn('a0', 4)], 'partial'), day).traenede, null)
  assert.equal(coachHomeModel(build(a, [logOn('a0', 4)]), day).traenede.text, 'Ingen trænede i går')
  assert.equal(coachHomeModel(build(a, [logOn('a0', 1)], 'partial'), day).traenede.text, 'Trænede i går: Syntetisk 1')
  assert.equal(coachHomeModel({ ...build(a, [logOn('a0', 1)]), loading: true }, day).traenede, null)
})
