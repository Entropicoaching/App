// Ordre 3929: coachens opfølgning på Entropi 2-forsiden. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteOverview from './AthleteOverview.mjs'
import { coachFollowUpE2Flag, foelgOpNote } from './foelgOp.mjs'
import { loadFollowUps, saveFollowUp } from '../../dashboard/coachFollowUp.mjs'

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
const athletes = ['a', 'b', 'c'].map((x, i) => ({ id: `o-${i + 1}`, name: `Syntetisk ${x}`, user_id: `u-${i + 1}`, status: 'active', snooze_until: null }))
const context = { day: '2026-11-28', athletes, plans: {}, calendarReady: true, complete: true, logs: { usable: true, complete: true, rows: [] }, actions: [], idag: [] }
const foelgOp = marks => ({ marks, error: '', save() { return true }, retry() {} })

test('tændt som standard; kun ?coachFollowUp=0 slukker', () => {
  for (const s of ['', '?coachFollowUp=1', '?coachFollowUp=true', '?x=0']) assert.equal(coachFollowUpE2Flag(s), true)
  assert.equal(coachFollowUpE2Flag('?coachFollowUp=0'), false)
})

test('markeret atlet står øverst med noten og slår Nyt siden sidst; kontrollen ligger under ⋯', () => {
  const marks = Object.assign(Object.create(null), { 'o-3': 'Ring om knæet' })
  const html = renderToStaticMarkup(h(AthleteOverview, { context, foelgOp: foelgOp(marks), sidst: { 'o-3': { video: 2 }, 'o-1': { video: 1 } } }))
  assert.ok(html.indexOf('data-u11-atlet="o-3"') < html.indexOf('data-u11-atlet="o-1"'), 'markeret først')
  assert.match(html, /data-u11-note="o-3"[^>]*>Følg op: Ring om knæet</)
  assert.match(html, /data-u11-note="o-1"[^>]*>Nyt: 1 video</, 'Siden sidst står stadig for de andre')
  assert.match(html, /data-follow-up-controls="o-1"/)
  assert.match(html, /Fjern opfølgning for Syntetisk c/)
})

test('slukket giver forsiden uændret, og gemte marks overlever en ny læsning', () => {
  const html = renderToStaticMarkup(h(AthleteOverview, { context }))
  assert.doesNotMatch(html, /Følg op|data-follow-up-controls/)
  const storage = memory()
  assert.equal(saveFollowUp({ storage, coachId: 'c-1', athletes, athleteId: 'o-2', note: 'Kort' }).error, '')
  const loaded = loadFollowUps(storage, 'c-1')
  assert.equal(foelgOpNote(loaded, 'o-2'), 'Følg op: Kort')
  assert.equal(foelgOpNote(loaded, 'o-1'), null)
  assert.equal(foelgOpNote(loadFollowUps(storage, 'c-2'), 'o-2'), null)
})
