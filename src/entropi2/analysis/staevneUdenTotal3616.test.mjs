// Ordre 3616: et stævneresultat uden total viser løftene og "total ikke registreret", eller summen ved tre løft.
// Ægte React og ægte Analysis; kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import Analysis from './Analysis.mjs'
import { meetRows } from './StaevnerView.mjs'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'

const meet = (meet_date, meet_name, squat, bench, deadlift, total, entered_by) =>
  ({ athlete_id: 'synthetic-s', meet_date, meet_name, squat, bench, deadlift, total, meet_type: 'sbd', entered_by })
const flush = () => new Promise(resolve => setImmediate(resolve))
const client = { from() { throw new Error('ingen læsning, værten har rækkerne') } }

async function items(meetResults) {
  const doc = sessionReactDocument()
  const host = doc.createElement('div'); doc.body.append(host)
  const globals = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true }
  const prior = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const root = createRoot(host)
  try {
    await act(async () => {
      root.render(h(Analysis, { entropi2: true, now: '2026-11-18T12:00:00Z', athlete: { id: 'synthetic-s', competition_date: null },
        fremgangLogs: [], exerciseLogs: [], u3Client: client, meetResults }))
      await flush(); await flush()
    })
    return Array.from(host.querySelectorAll('[data-analysis-meets] li')).map(li => li.textContent)
  } finally {
    await act(async () => root.unmount())
    for (const [key, descriptor] of prior) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]
    }
  }
}

const two = meet('2026-09-20', 'Syntetisk stævne', 185, 122.5, null, null, 'coach')
const three = meet('2026-03-14', 'Syntetisk forårsstævne', 180, 120, 220, null, 'athlete')

test('total null med to løft viser løftene og total ikke registreret', async () => {
  const list = await items([two])
  assert.equal(list.length, 1)
  assert.match(list[0], /Total ikke registreret/)
  assert.match(list[0], /Squat 185 kg/)
  assert.match(list[0], /Bænkpres 122,5 kg/)
  assert.doesNotMatch(list[0], /null|NaN/)
})

test('total null med alle tre løft viser summen', async () => {
  const list = await items([three])
  assert.match(list[0], /Total 520 kg/)
  assert.doesNotMatch(list[0], /ikke registreret|null|NaN/)
})

test('række uden total og uden løft viser ingen totallinje', async () => {
  const list = await items([meet('2026-09-20', 'Syntetisk stævne', null, null, null, null, 'coach')])
  assert.doesNotMatch(list[0], /Total|null|NaN/)
})
