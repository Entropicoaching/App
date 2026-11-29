import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteOverview, { athleteOverviewModel } from './AthleteOverview.mjs'
import { CoachView } from './CoachScreen.mjs'

// Ordre 2566m (Marc 29. nov.: "jeg savner at møde en konkret forside"): Kræver dig, så søgning og én kompakt linje pr. atlet
// (navn, prik, højst én note), så alt andet foldet. Kun syntetiske atleter.
const day = '2026-11-28'
const dayPlus = n => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)
const navne = ['Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliet', 'Kilo', 'Lima']
const athletes = navne.map((n, i) => ({ id: `o-${i + 1}`, name: `Syntetisk ${n}`, user_id: `u-${i + 1}`, status: 'active', snooze_until: null }))
athletes[1] = { ...athletes[1], status: 'ferie', vacation_until: dayPlus(7) }
athletes[2] = { ...athletes[2], status: 'peaking', competition_date: dayPlus(10) }
athletes[3] = { ...athletes[3], competition_date: dayPlus(10) }
athletes[4] = { ...athletes[4], snooze_until: dayPlus(3) }
athletes[5] = { ...athletes[5], user_id: null }
const week = (id, start, n) => ({ id: `w-${id}-${n}`, athlete_id: id, week_number: n, block_name: 'Base', start_date: start, exercise_count: 3 })
const plans = Object.fromEntries(athletes.map(a => [a.id, [week(a.id, '2026-11-23', 1), week(a.id, '2026-11-30', 2)]]))
const context = { day, athletes, plans, calendarReady: true, complete: true, logs: { usable: true, complete: true, rows: [] },
  actions: [], idag: [{ athlete: athletes[0] }] }

test('2566m model: prik og højst én kort note pr. atlet', () => {
  const by = Object.fromEntries(athleteOverviewModel(context).map(r => [r.athlete.id, r]))
  assert.equal(by['o-1'].prik, 'kraever', 'står i Kræver dig i dag')
  assert.equal(by['o-1'].note, null)
  assert.equal(by['o-2'].note, 'Ferie til 5/12'); assert.equal(by['o-2'].prik, 'pause')
  assert.equal(by['o-3'].note, 'Peaking · Stævne om 10 dage', 'status og stævne i én note')
  assert.equal(by['o-4'].note, 'Stævne om 10 dage')
  assert.equal(by['o-5'].note, 'Udsat til 1/12'); assert.equal(by['o-5'].prik, 'pause')
  assert.equal(by['o-6'].note, 'Ikke tilknyttet')
  assert.equal(by['o-7'].prik, 'rolig'); assert.equal(by['o-7'].note, null)
  for (const row of Object.values(by)) assert.ok(row.note === null || row.note.split(' · ').length <= 2)
})

test('2566m render: søgefeltet står altid, listen er alfabetisk og hver linje er ét tryk ind', () => {
  const calls = []
  const html = renderToStaticMarkup(h(AthleteOverview, { context: { ...context, athletes: athletes.slice(0, 3) }, openProfile: (...a) => calls.push(a) }))
  assert.match(html, /<input type="search" aria-label="Søg efter atletnavn"/, 'også med få atleter')
  assert.doesNotMatch(html, / af 3/, 'tællingen står kun under søgning')
  const navneIRaekkefoelge = [...html.matchAll(/aria-label="Åbn programmet for ([^"]+)"/g)].map(m => m[1])
  assert.deepEqual(navneIRaekkefoelge, ['Syntetisk Alfa', 'Syntetisk Bravo', 'Syntetisk Charlie'])
  const soeg = renderToStaticMarkup(h(AthleteOverview, { context, query: 'bravo' }))
  assert.match(soeg, /1 af 12/)
  assert.equal((soeg.match(/data-u11-atlet=/g) ?? []).length, 1)
})

test('2566m forside: Kræver dig først, så søgning og liste, så Ugen og Mere foldet; Kræver dig bærer højst 5 og Vis alle', () => {
  const ids = athletes.map(a => a.id)
  const p = { enabled: true, tab: 'home', today: new Date(`${day}T10:00:00Z`), session: { user: { id: 'owner-1' } },
    readContext: { coachId: 'owner-1', day, athleteIds: ids }, athletes, loading: false, loadError: false, calendarWeeks: plans,
    coachActionsStatus: { calendar: 'ready', activity: { state: 'ready', day, ids, rows: [] } },
    coachMorningData: { messages: { state: 'ready', day, ids, rows: [] }, videos: { state: 'ready', day, ids: null, rows: [] } },
    latestByTrack: Object.fromEntries(ids.map(id => [id, { besked: { athlete_id: id, content: 'Syntetisk', created_at: `${day}T07:00:00Z` } }])),
    unreadByTrack: Object.fromEntries(ids.map(id => [id, { besked: 1 }])),
    setView() {}, setSelectedAthlete() {}, openCoachPriorityItem() {}, openProfile() {} }
  const html = renderToStaticMarkup(CoachView(p))
  const at = s => html.indexOf(s)
  assert.ok(at('data-coach-idag') < at('type="search"') && at('type="search"') < at('data-coach-fold="ugen"') && at('data-coach-fold="ugen"') < at('data-coach-fold="mere"'))
  const idag = html.slice(at('data-coach-idag'), at('aria-label="Dine atleter"'))
  assert.equal((idag.match(/data-coach-action=/g) ?? []).length, 12, 'fem åbne og resten i Vis alle')
  assert.match(idag, /Vis alle \(12\)/)
  assert.equal(idag.split('data-coach-fold="idag-resten"')[0].match(/data-coach-action=/g).length, 5)
  assert.doesNotMatch(html.slice(at('data-coach-fold="ugen"') - 60, at('data-coach-fold="ugen"') + 60), /open=""/)
})
