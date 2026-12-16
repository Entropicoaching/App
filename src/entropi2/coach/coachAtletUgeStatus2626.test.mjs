// Ordre 2626: coachens atletside siger selv, om programmet er udløbet, om næste uge mangler, eller hvor langt ugerne er sendt.
// Det stod før på forsiden (Mangler ny uge, Sendt), som 2566m har foldet. Kun syntetiske uger.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import UgeStatus, { ugeStatusLinje } from './CoachAtletUgeStatus2626.mjs'

const uge = start => ({ id: start, start_date: start, sessions: [{ exercises: [{ id: 'x' }] }] })
const LOERDAG = '2026-11-28'

test('2626: ingen uger giver ingen linje (siden har allerede Ingen uger endnu)', () => {
  assert.equal(ugeStatusLinje([], LOERDAG), null)
})
test('2626: programmet er udløbet', () => {
  assert.deepEqual(ugeStatusLinje([uge('2026-11-09')], LOERDAG), { tone: 'warn', text: 'Programmet er udløbet' })
})
test('2626: gamle uger uden øvelser tæller ikke som program (samme regel som forsiden)', () => {
  assert.deepEqual(ugeStatusLinje([{ id: 'x', start_date: '2026-11-09', sessions: [] }], LOERDAG), { tone: 'warn', text: 'Programmet er udløbet' })
})
test('4274: ny uge uden pas er ikke et udløbet program', () => {
  assert.deepEqual(ugeStatusLinje([{ id: 'x', start_date: '2026-11-23', week_number: 1, sessions: [] }], LOERDAG), { tone: 'warn', text: 'Uge 1 har ingen pas endnu' })
  assert.deepEqual(ugeStatusLinje([{ id: 'x', start_date: null, week_number: 1, sessions: [{ exercises: [] }] }], LOERDAG), { tone: 'warn', text: 'Uge 1 har ingen pas endnu' })
})
test('2626: fredag til søndag uden uge til næste mandag mangler ny uge', () => {
  assert.deepEqual(ugeStatusLinje([uge('2026-11-23')], LOERDAG), { tone: 'warn', text: 'Mangler ny uge: ingen uge sendt til 30. nov.' })
})
test('2626: næste uge er sendt', () => {
  assert.deepEqual(ugeStatusLinje([uge('2026-11-23'), uge('2026-11-30')], LOERDAG), { tone: 'ok', text: 'Ny uge sendt: programmet dækker til og med 6. dec.' })
})
test('2626: midt på ugen er der intet at mangle, kun hvor langt programmet rækker', () => {
  assert.deepEqual(ugeStatusLinje([uge('2026-11-23')], '2026-11-25'), { tone: 'ok', text: 'Programmet dækker til og med 29. nov.' })
})
test('2626: komponenten viser linjen med data-attribut, og intet uden linje', () => {
  const html = render(h(UgeStatus, { weeks: [uge('2026-11-23')], day: LOERDAG }))
  assert.match(html, /data-atletside-ugestatus="warn"/); assert.match(html, /Mangler ny uge/)
  assert.equal(render(h(UgeStatus, { weeks: [], day: LOERDAG })), '')
})
