// Ordre 2958: stævnedagen åbnes fra Hjem kun på selve dagen (dansk kalenderdag), og kun for atleten selv.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import HomeStaevnedag, { isMeetDay } from './HomeStaevnedag.mjs'

const athlete = { id: '29580000-0000-4000-8000-000000000001', competition_date: '2026-12-05' }

test('2958: kortet vises kun på stævnedagen', () => {
  assert.equal(isMeetDay(athlete, new Date('2026-12-05T08:00:00Z')), true)
  assert.equal(isMeetDay(athlete, new Date('2026-12-04T23:30:00Z')), true)
  assert.equal(isMeetDay(athlete, new Date('2026-12-04T12:00:00Z')), false)
  assert.equal(isMeetDay(athlete, new Date('2026-12-06T08:00:00Z')), false)
  assert.equal(isMeetDay({ id: athlete.id, competition_date: null }), false)
  const read = () => assert.fail('planen læses først, når atleten åbner')
  const on = renderToStaticMarkup(h(HomeStaevnedag, { athlete, now: new Date('2026-12-05T08:00:00Z'), readPlan: read }))
  assert.match(on, /data-staevnedag-hjem/); assert.match(on, /Åbn stævnedagen · tast dine forsøg/)
  assert.equal(renderToStaticMarkup(h(HomeStaevnedag, { athlete, now: new Date('2026-12-04T08:00:00Z'), readPlan: read })), '')
})

test('2958: HomeSession monterer kortet kun for atleten selv, ikke i låste AthleteView eller Dashboard', () => {
  const src = readFileSync(new URL('./HomeSession.mjs', import.meta.url), 'utf8')
  assert.match(src, /props\.readOnly !== true && props\.coachOwnTraining !== true &&\s*h\(HomeStaevnedag/)
  for (const locked of ['../../AthleteView.jsx', '../../Dashboard.jsx'])
    assert.doesNotMatch(readFileSync(new URL(locked, import.meta.url), 'utf8'), /HomeStaevnedag|athleteMeetSend/)
})
