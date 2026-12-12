import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { threadOf, trackOf, sendKeyAction } from './coachEnTraad.mjs'

// Ordre 3923: beskeder og teknik i én tråd pr. atlet; Enter laver ny linje, kun Ctrl/Cmd+Enter sender.
const m = (id, at, category, sender = 'athlete') => ({ id, created_at: at, category, sender_role: sender, content: id })

test('begge spor ligger i én tråd sorteret efter tid, og indlæg uden spor er Besked', () => {
  const rows = [m('c', '2026-12-03T10:00:00Z', 'teknik'), m('a', '2026-12-01T10:00:00Z', null), m('b', '2026-12-02T10:00:00Z', 'besked', 'coach')]
  assert.deepEqual(threadOf(rows).map(x => x.id), ['a', 'b', 'c'])
  assert.deepEqual(threadOf(rows).map(x => x.track), ['besked', 'besked', 'teknik'])
  assert.equal(trackOf({ category: 'teknik' }), 'teknik')
  assert.equal(trackOf({}), 'besked')
})

test('tråden ændrer ikke de gemte rækker', () => {
  const rows = [m('b', '2026-12-02T10:00:00Z', 'teknik'), m('a', '2026-12-01T10:00:00Z', 'besked')]
  const copy = JSON.parse(JSON.stringify(rows))
  threadOf(rows)
  assert.deepEqual(rows, copy)
  assert.equal(threadOf(rows)[0].msg, rows[1])
})

test('Enter sender aldrig alene; Ctrl eller Cmd med Enter sender', () => {
  assert.equal(sendKeyAction({ key: 'Enter' }), 'ny-linje')
  assert.equal(sendKeyAction({ key: 'Enter', shiftKey: true }), 'ny-linje')
  assert.equal(sendKeyAction({ key: 'Enter', ctrlKey: true }), 'send')
  assert.equal(sendKeyAction({ key: 'Enter', metaKey: true }), 'send')
  assert.equal(sendKeyAction({ key: 'a', ctrlKey: true }), 'ingen')
  assert.equal(sendKeyAction({ key: 'Enter', ctrlKey: true, isComposing: true }), 'ingen')
})

test('fanen bruger tråden, mærker og Send-knap, og Enter-sender er væk', () => {
  const src = readFileSync(new URL('./BeskederTab.jsx', import.meta.url), 'utf8')
  assert.match(src, /coachEnTraad\.mjs/)
  assert.match(src, /threadOf\(messages\)/)
  assert.match(src, /data-spor-maerke/)
  assert.doesNotMatch(src, /e\.key === 'Enter' && sendCoachMessage\(\)/)
  assert.match(src, /<textarea/)
  assert.match(src, /onClick=\{sendCoachMessage\}/)
  assert.match(src, /QuickReplies/)
})
