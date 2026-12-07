// Ordre 3055: Indbakkens check-in-linje siger smerte 5 eller mere og under halvdelen af ugens pas logget, og de
// linjer står først. Tal fra check-in'en (pain) og fra forsidens kalenderuger og aktivitetsrækker. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'
import { checkinVigtigt, checkinLogTal, checkinSignaler } from './checkinSignal.mjs'

const day = '2026-12-06', UGE = '2026-11-30'
const ATLETER = [
  { id: 'syn-alfa', name: 'Alfa Syntetisk', pain: 1, logs: 3 },
  { id: 'syn-beta', name: 'Beta Syntetisk', pain: 6, logs: 3 },
  { id: 'syn-gamma', name: 'Gamma Syntetisk', pain: 0, logs: 0 },
  { id: 'syn-delta', name: 'Delta Syntetisk', pain: 2, logs: 3 },
  { id: 'syn-epsilon', name: 'Epsilon Syntetisk', pain: 1, logs: 1 },
]
const logRows = () => ATLETER.flatMap(a => Array.from({ length: a.logs }, (_, i) => [1, 2, 3].map(sn => ({
  id: `${a.id}-log-${i}-${sn}`, athlete_id: a.id, logged_at: `2026-12-0${1 + i * 2}T17:00:00Z`, skipped: false,
  exercises: { sessions: { id: `${a.id}-pas-${i}` } } }))).flat())
const signaler = () => Object.fromEntries(ATLETER.map((a, i) => [a.id, { week_start: UGE, sent_at: `2026-12-05T1${i}:00:00Z`, pain: a.pain }]))
function fixture() {
  const p = productionFixture(), ids = ATLETER.map(a => a.id)
  return { ...p, today: day, tab: 'inbox', readContext: { coachId: 'synthetic-coach', day, athleteIds: ids },
    athletes: ATLETER.map(({ id, name }) => ({ id, name })),
    calendarWeeks: Object.fromEntries(ids.map(id => [id, [{ start_date: UGE, session_count: 3, exercise_count: 3 }]])),
    coachActionsStatus: { calendar: 'ready', activity: { state: 'ready', day, ids, rows: logRows() } },
    coachMorningData: { messages: { state: 'ready', day, ids, rows: [] }, videos: { state: 'ready', day, ids, rows: [] } },
    coachNutrition: { ...p.coachNutrition, day, athleteIds: ids, rows: [], through: day } }
}
// 3004 gav rækken avatar og navn foran teksten; teksten læses efter navnet.
const linjer = html => [...html.matchAll(/data-coach-checkin="([^"]+)"[^>]*aria-label="([^"]+)"[^>]*>.*?<\/strong><span[^>]*> · ([^<]+)</g)]
  // Rækken ender med ventetid (3004), fx " · i går"; den ligger uden for check-in-teksten, som aria-label bærer.
  .map(([, id, label, tekst]) => ({ id, label, tekst: tekst.startsWith(label.split(' fra ')[0]) ? label.split(' fra ')[0] : tekst }))

test('smerte 6 står først med tekst, 0 af 3 logget bagefter med tekst, smerte 2 og fuld log uændret', () => {
  const ud = linjer(render(h(CoachView, { ...fixture(), checkinSignaler: signaler() })))
  assert.equal(ud.length, 5)
  assert.equal(ud[0].id, 'syn-beta')
  assert.equal(ud[0].tekst, 'Check-in uge 49 · smerte 6/10')
  assert.equal(ud[0].label, 'Check-in uge 49 · smerte 6/10 fra Beta Syntetisk, åbn Oversigt')
  assert.deepEqual(ud.slice(1, 3).map(l => l.id).sort(), ['syn-epsilon', 'syn-gamma'])
  assert.equal(ud.find(l => l.id === 'syn-gamma').tekst, 'Check-in uge 49 · 0 af 3 pas logget')
  assert.equal(ud.find(l => l.id === 'syn-epsilon').tekst, 'Check-in uge 49 · 1 af 3 pas logget')
  assert.match(ud.find(l => l.id === 'syn-gamma').label, /0 af 3 pas logget fra Gamma Syntetisk/)
  for (const id of ['syn-alfa', 'syn-delta']) assert.equal(ud.find(l => l.id === id).tekst, 'Check-in uge 49')
  assert.deepEqual(ud.slice(3).map(l => l.id).sort(), ['syn-alfa', 'syn-delta'])
})

test('kan aktivitetslæsningen ikke bære tallet, vises kun smerten, og resten er som før', () => {
  const p = fixture()
  for (const activity of [{ state: 'error' }, { state: 'loading' }, { ...p.coachActionsStatus.activity, day: '2026-12-05' }]) {
    const ud = linjer(render(h(CoachView, { ...p, coachActionsStatus: { calendar: 'ready', activity }, checkinSignaler: signaler() })))
    assert.equal(ud[0].tekst, 'Check-in uge 49 · smerte 6/10')
    assert.ok(ud.slice(1).every(l => l.tekst === 'Check-in uge 49'), JSON.stringify(ud))
  }
  const udenSmerte = { ...signaler() }
  delete udenSmerte['syn-beta'].pain
  assert.equal(checkinVigtigt(udenSmerte['syn-beta'], null).tekst, 'Check-in uge 49')
})

test('logtallet regner pas i programugen, og en afskåret læsning tæller kun, når ugen er hel', () => {
  const uger = [{ start_date: UGE, session_count: 3 }], rows = logRows(), sig = { week_start: UGE }
  assert.deepEqual(checkinLogTal('syn-alfa', sig, uger, { usable: true, complete: true, rows }), { logget: 3, planlagt: 3 })
  assert.deepEqual(checkinLogTal('syn-gamma', sig, uger, { usable: true, complete: true, rows }), { logget: 0, planlagt: 3 })
  assert.equal(checkinLogTal('syn-gamma', sig, uger, { usable: true, complete: false, rows }), null)
  const gammel = { id: 'x', athlete_id: 'syn-alfa', logged_at: '2026-11-20T10:00:00Z', skipped: false }
  assert.deepEqual(checkinLogTal('syn-gamma', sig, uger, { usable: true, complete: false, rows: [...rows, gammel] }), { logget: 0, planlagt: 3 })
  assert.equal(checkinLogTal('syn-gamma', sig, [{ start_date: UGE, session_count: 0 }], { usable: true, complete: true, rows }), null)
  assert.equal(checkinLogTal('syn-gamma', sig, [], { usable: true, complete: true, rows }), null)
  assert.equal(checkinLogTal('syn-gamma', sig, uger, { usable: false, complete: false, rows: [] }), null)
  assert.deepEqual(checkinVigtigt({ week_start: UGE, pain: 5 }, { logget: 2, planlagt: 3 }), { rang: 0, tekst: 'Check-in uge 49 · smerte 5/10' })
  assert.deepEqual(checkinVigtigt({ week_start: UGE, pain: 4 }, { logget: 1, planlagt: 4 }), { rang: 1, tekst: 'Check-in uge 49 · 1 af 4 pas logget' })
  assert.deepEqual(checkinVigtigt({ week_start: UGE, pain: 9 }, { logget: 0, planlagt: 2 }), { rang: 0, tekst: 'Check-in uge 49 · smerte 9/10 · 0 af 2 pas logget' })
})

test('signalet bærer check-in-rækkens smerte, kun som helt tal fra 0 til 10', () => {
  const NOW = new Date('2026-12-06T10:00:00Z')
  const ud = checkinSignaler([
    { athlete_id: 'a', week_start: UGE, sent_at: '2026-12-05T10:00:00Z', pain: 6 },
    { athlete_id: 'b', week_start: UGE, sent_at: '2026-12-05T10:00:00Z', pain: null },
    { athlete_id: 'c', week_start: UGE, sent_at: '2026-12-05T10:00:00Z', pain: 'høj' },
  ], {}, NOW)
  assert.equal(ud.a.pain, 6)
  assert.deepEqual(ud.b, { week_start: UGE, sent_at: '2026-12-05T10:00:00Z' })
  assert.equal('pain' in ud.c, false)
})
