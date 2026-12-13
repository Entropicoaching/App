// Ordre 4091: Noter ét tryk fra coachens forside. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteOverview from './AthleteOverview.mjs'
import { NoterKnap, openNoter, NOTER_TAB } from './NoterKnap4091.mjs'

const athletes = ['a', 'b'].map((x, i) => ({ id: `o-${i + 1}`, name: `Syntetisk ${x}`, user_id: `u-${i + 1}`, status: 'active', snooze_until: null }))
const context = { day: '2026-11-28', athletes, plans: {}, calendarReady: true, complete: true, logs: { usable: true, complete: true, rows: [] }, actions: [], idag: [] }

test('hver række har en Noter-knap, når profil kan åbnes', () => {
  const html = renderToStaticMarkup(h(AthleteOverview, { context, openProfile: () => {} }))
  for (const a of athletes) assert.match(html, new RegExp(`data-4091-noter="${a.id}"[^>]*aria-label="Noter for ${a.name}"`))
})

test('uden openProfile vises ingen knap', () => {
  assert.doesNotMatch(renderToStaticMarkup(h(AthleteOverview, { context })), /data-4091-noter/)
  assert.equal(NoterKnap({ athlete: athletes[0] }), null)
})

test('et tryk åbner den valgte atlets Noter-fane', () => {
  const calls = []
  openNoter((...args) => calls.push(args), athletes[1])
  assert.deepEqual(calls, [[athletes[1], 'noter', 'list']])
  assert.equal(NOTER_TAB, 'noter')
  assert.equal(openNoter(() => { throw new Error('nej') }, null), undefined)
})
