import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { pasDag } from './enkelPas.mjs'

// Ordre 3288: Enkel visning viser coachens noter, markerer dagens pas og skiller kommende pas fra dagens.
// 2026-12-02 er en onsdag (weekday 2); ugen starter mandag 2026-11-30.
const NU = new Date('2026-12-02T09:00:00+01:00')
const ex = (id, name, note) => ({ id, name, sets: 2, reps: '5', intensity: 'RPE 8', note, recommended_weight: 60 })
const week = { id: 'synthetic-w', start_date: '2026-11-30', coach_note: 'Syntetisk ugenote: hold teknikken ren',
  sessions: [
    { id: 's-man', title: 'Mandag pas', weekday: 0, exercises: [ex('e1', 'Knæbøj', null)] },
    { id: 's-ons', title: 'Onsdag pas', weekday: 2, exercises: [ex('e2', 'Bænkpres', 'pause 3 min, stop ved RPE 8')] },
    { id: 's-fre', title: 'Fredag pas', weekday: 4, exercises: [ex('e3', 'Dødløft', null)] },
    { id: 's-fri', title: 'Uden dag', exercises: [ex('e4', 'Roning', null)] },
  ] }
const render = extra => renderToStaticMarkup(h(EnkelUge, { week, allWeeks: [week], now: NU, exerciseLogs: [], gem: async () => {}, ...extra }))
const pasHtml = (html, id) => html.split(`data-enkel-pas="${id}"`)[1].split('</article>')[0]

test('pasDag: i dag, kommer, tidligere og ukendt', () => {
  const dag = i => pasDag(week.sessions[i], week, [week], NU)
  assert.equal(dag(0), null)
  assert.equal(dag(1), 'idag')
  assert.equal(dag(2), 'kommer')
  assert.equal(dag(3), null)
  assert.equal(pasDag(week.sessions[1], week, [week], new Date('2026-12-09T09:00:00+01:00')), null, 'uden for ugen')
  assert.equal(pasDag(week.sessions[1], null, [week], NU), null)
  assert.equal(pasDag(week.sessions[1], week, [week], 'ikke en dato'), null)
})

test('øvelsens note og ugens coachnote vises', () => {
  const html = render({})
  assert.match(html, /pause 3 min, stop ved RPE 8/)
  assert.equal((html.match(/Syntetisk ugenote/g) || []).length, 1, 'ugenoten står én gang')
  assert.equal((html.match(/data-enkel-note/g) || []).length, 1, 'kun øvelser med note')
})

test('kun dagens pas har "I dag"', () => {
  const html = render({})
  assert.equal((html.match(/data-enkel-idag/g) || []).length, 1)
  assert.match(pasHtml(html, 's-ons'), /I dag/)
  assert.doesNotMatch(pasHtml(html, 's-fre'), /I dag/)
  assert.doesNotMatch(pasHtml(html, 's-man'), /I dag/)
})

test('uden gyldig dato er alt som før: ingen "I dag"', () => {
  assert.doesNotMatch(render({ week: { ...week, start_date: 'ugyldig' } }), /data-enkel-idag/)
})
