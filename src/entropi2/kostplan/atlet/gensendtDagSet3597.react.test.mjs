import test from 'node:test'
import assert from 'node:assert/strict'
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { KostLag } from './KostIDag.mjs'
import { markOncePerVersion } from './markSeen.mjs'
import { tick, hostFixture } from '../../nutrition/diaryTemplate.fixture.mjs'

// 3597: coachen gensender en dag, mens atletens Kost er åben. Den nye planversion skal markeres set,
// når den står synligt; samme version skriver ikke igen. Syntetisk atlet, ingen database.
test('markOncePerVersion: ny version skriver igen, samme version ikke', () => {
  const writes = []
  const mark = markOncePerVersion(() => writes.push('skriv'))
  assert.equal(mark('v1'), true)
  assert.equal(mark('v1'), false)
  assert.equal(mark('v2'), true)
  assert.equal(mark('v2'), false)
  assert.equal(writes.length, 2)
})

test('KostLag kalder onSeen igen med den nye planversion, mens laget er åbent', async t => {
  const dom = hostFixture(), root = createRoot(dom.host)
  const calls = []
  const onSeen = revision => calls.push(revision)
  const render = planRevision => act(async () => {
    root.render(h(KostLag, { quick: false, preview: false, athleteId: 'syntetisk-atlet', date: '2026-11-05', planSeen: true, planRevision, onSeen }, h('div', null, 'indhold')))
    for (let i = 0; i < 6; i++) await tick()
  })
  t.after(async () => { await act(async () => { root.unmount(); await tick() }); dom.restore() })
  await render('version-1')
  await render('version-1')
  assert.deepEqual(calls, ['version-1'])
  await render('version-2')
  assert.deepEqual(calls, ['version-1', 'version-2'])
})
