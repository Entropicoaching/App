// Ordre 3179: ugeskiftet søndag til mandag med frosset tid (Europe/Copenhagen), uanset processens tidszone.
// Syntetisk program: uge 1 fra 30. nov. med pas mandag, onsdag og fredag; uge 2 fra 7. dec. med pas mandag og torsdag.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount } from '../../athlete/trainingFullscreenFake.mjs'

const loader = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react') return { shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent(`export * from ${JSON.stringify(new URL('../../athlete/trainingFullscreenFake.mjs', import.meta.url).href)}; export const useMemo = fn => fn();`) }
  // ugeHjaelp logger fejl via supabase; prøven skal ikke oprette en klient.
  if (/\/supabase(\.js)?$/.test(specifier)) return { shortCircuit: true, url: 'data:text/javascript,export const supabase = {}' }
  return next(specifier, context)
} })
test.after(() => loader.deregister())
const { default: Home } = await import('./AthleteHome.mjs')
const { computeActiveWeekIdx } = await import('../../athlete/ugeHjaelp.js')

const athlete = { id: 'synthetic-3179', name: 'Testatlet' }
const pas = (id, weekday) => ({ id, weekday, title: `Pas ${id}`, exercises: [{ id: `${id}-ex`, name: 'Syntetisk løft', sets: 1 }] })
const uge1 = { id: 'u1', athlete_id: athlete.id, week_number: 1, start_date: '2026-11-30', sessions: [pas('a', 0), pas('b', 2), pas('c', 4)] }
const uge2 = { id: 'u2', athlete_id: athlete.id, week_number: 2, start_date: '2026-12-07', sessions: [pas('d', 0), pas('e', 3)] }
const weeks = [uge1, uge2]

const NU = {
  soen2330: new Date('2026-12-06T23:30:00+01:00'),
  man0030: new Date('2026-12-07T00:30:00+01:00'),
  man0800: new Date('2026-12-07T08:00:00+01:00'),
  // Samme vægur på en telefon i UTC: søndag 23:30 UTC er mandag 00:30 i Danmark.
  utcSoen2330: new Date('2026-12-06T23:30:00Z'),
}

test('3179: aktiv uge følger dansk kalenderdag ved ugeskiftet', () => {
  assert.equal(computeActiveWeekIdx(weeks, NU.soen2330), 0, 'søndag 23:30 er stadig uge 1')
  assert.equal(computeActiveWeekIdx(weeks, NU.man0030), 1, 'mandag 00:30 er uge 2')
  assert.equal(computeActiveWeekIdx(weeks, NU.man0800), 1, 'mandag 08:00 er uge 2')
  assert.equal(computeActiveWeekIdx(weeks, NU.utcSoen2330), 1, 'søndag 23:30 UTC er mandag i Danmark og dermed uge 2')
  // Udateret næste uge udledes fra ankeret; fremtidige uger vælges ikke.
  assert.equal(computeActiveWeekIdx([uge1, { ...uge2, start_date: null }], NU.man0030), 1)
  assert.equal(computeActiveWeekIdx([uge1, { ...uge2, start_date: null }], NU.soen2330), 0)
  assert.equal(computeActiveWeekIdx([{ ...uge1, start_date: '2026-12-14' }], NU.man0030), 0)
})

const show = (t, now, currentWeek) => {
  const view = mount(Home, { enabled: true, athlete, now, allWeeks: weeks, currentWeek, exerciseLogs: [], storage: null, onStartSession() {} })
  t.after(() => view.unmount())
  return view
}
const text = node => typeof node === 'object' ? node.children.map(text).join('') : String(node)
const startButton = view => view.nodes(n => n.type === 'button' && /^Start (dagens|næste) pas$/.test(text(n)))[0]

test('3179: søndag aften siger Hjem ikke, at en ny uge er startet', t => {
  const view = show(t, NU.soen2330, uge1)
  assert.doesNotMatch(view.text(), /En ny uge er startet|Genindlæs siden/)
  assert.match(view.text(), /Passet hører til næste uge\. Du kan registrere det fra 7\. dec\./)
  assert.equal(startButton(view).props.disabled, true, 'næste uges pas registreres ikke i uge 1')
})

test('3179: mandag med ny uge indlæst kan dagens pas startes uden genindlæsning', t => {
  for (const now of [NU.man0030, NU.man0800, NU.utcSoen2330]) {
    const view = show(t, now, weeks[computeActiveWeekIdx(weeks, now)])
    assert.doesNotMatch(view.text(), /En ny uge er startet|Passet hører til næste uge/)
    assert.equal(startButton(view)?.props.disabled, false, `start skal være mulig ${now.toISOString()}`)
    assert.match(view.text(), /Start dagens pas/)
  }
})

test('3179: appen åben siden søndag beder stadig om genindlæsning mandag', t => {
  const view = show(t, NU.man0800, uge1)
  assert.match(view.text(), /En ny uge er startet/)
})

test('3179: coachens uge og søndagsregel (3005) følger dansk kalenderdag', async () => {
  const { currentWeekNo } = await import('../../dashboardShared.js')
  const { danskUgedag } = await import('../../dashboard/programAutoAabning3005.mjs')
  assert.equal(currentWeekNo(weeks, null, NU.soen2330), 1)
  assert.equal(currentWeekNo(weeks, null, NU.man0030), 2)
  assert.equal(currentWeekNo(weeks, null, NU.utcSoen2330), 2)
  assert.equal(currentWeekNo([uge1, { ...uge2, start_date: null }], null, NU.man0800), 2)
  assert.equal(danskUgedag(NU.soen2330), 6)
  assert.equal(danskUgedag(NU.man0030), 0)
  assert.equal(danskUgedag(NU.utcSoen2330), 0)
  assert.equal(danskUgedag(new Date('2026-12-06T00:30:00+01:00')), 6, 'søndag 00:30 i Danmark er lørdag i UTC')
})
