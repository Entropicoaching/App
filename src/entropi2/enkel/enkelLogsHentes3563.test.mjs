// Ordre 3563: mens ugens sæt hentes, eller hentningen fejlede, er exerciseLogs tom. "Pas lavet" ville da gemme planens tal
// for alle sæt, og sætskriveren slår rækken op og opdaterer den: atletens rigtige kg og reps blev overskrevet.
// Ugens knapper venter derfor, til sættene er hentet; ved fejl står en besked og "Hent igen".
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { planlagteSaet } from './enkelPas.mjs'

const squat = { id: 'e1', name: 'Squat', sets: 2, reps: '5', intensity: 'RPE 8', recommended_weight: 80 }
const uge = { id: 'w1', start_date: '2026-11-30', sessions: [{ id: 's1', title: 'Pas 1', exercises: [squat] }] }
const timers = { setTimeout: () => 1, clearTimeout: () => {} }
const render = extra => renderToStaticMarkup(h(EnkelUge, { week: uge, exerciseLogs: [], gem: async () => true, skipSet: async () => true,
  timers, now: new Date('2026-12-02T10:00:00Z'), ...extra }))

test('3563: med tom liste ville "Pas lavet" skrive planens tal for alle sæt (derfor må knappen ikke vises, før sættene er hentet)', () => {
  assert.equal(planlagteSaet(uge.sessions[0], [], null).length, 2)
})

test('3563: mens sættene hentes, vises hverken "Pas lavet" eller "Ikke lavet"', () => {
  const html = render({ logsHentes: true })
  assert.doesNotMatch(html, /data-enkel-pas-lavet/)
  assert.doesNotMatch(html, /data-enkel-ikke-lavet/)
  assert.match(html, /data-enkel-logs="henter"/)
  assert.match(html, /Henter dine sæt/)
})

test('3563: fejlet hentning viser besked og "Hent igen", ingen "Pas lavet"', () => {
  let hentet = 0
  const html = render({ logsFejl: true, hentLogsIgen: () => { hentet++ } })
  assert.doesNotMatch(html, /data-enkel-pas-lavet/)
  assert.match(html, /role="alert" data-enkel-logs="fejl"/)
  assert.match(html, /data-enkel-logs-igen/)
  assert.equal(hentet, 0)
})

test('3563: hentede sæt giver "Pas lavet" som før, og et lavet pas står som lavet', () => {
  assert.match(render({ logsHentes: false, logsFejl: false }), /data-enkel-pas-lavet/)
  const logs = [1, 2].map(n => ({ exercise_id: 'e1', set_number: n, weight: 82.5, reps_completed: 5 }))
  const html = render({ exerciseLogs: logs, logsHentes: true })
  assert.match(html, /data-enkel-lavet=""/)
})

test('3563: uden flag (Program, ældre kaldere) er visningen uændret', () => {
  const html = render({})
  assert.match(html, /data-enkel-pas-lavet/)
  assert.doesNotMatch(html, /data-enkel-logs/)
})

test('3563: Hjem sender sæt-loggens indlæsning, fejl og genhentning videre til Enkel visning', () => {
  const src = readFileSync(new URL('../home/HomeSession.mjs', import.meta.url), 'utf8')
  assert.match(src, /logsHentes: props\.exerciseLogsLoading === true && logsHentetUge\.current !== props\.currentWeek\?\.id, logsFejl: props\.exerciseLogsError === true/)
  // Genhentningen efter hvert gemt sæt: en uge, der er hentet én gang, tæller som hentet.
  assert.match(src, /props\.exerciseLogsLoading !== true && props\.exerciseLogsError !== true && props\.currentWeek\?\.id != null\) logsHentetUge\.current = props\.currentWeek\.id/)
  assert.match(src, /hentLogsIgen: typeof props\.onRetryExerciseLogs === 'function'/)
})
