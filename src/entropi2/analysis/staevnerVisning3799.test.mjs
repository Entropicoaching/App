// Ordre 3799: stævnelisten ser et nyt resultat, skjuler ikke det femte stævne og sammenligner kun samme meet_type.
// Ægte React og ægte Analysis; kun DOM og klienten er syntetiske.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h, act } from 'react'
import { createRoot } from 'react-dom/client'
import Analysis from './Analysis.mjs'
import { meetRows, meetChange } from './StaevnerView.mjs'
import { sessionReactDocument } from '../session/sessionQuickSetReactDom.mjs'

const meet = (meet_date, meet_name, squat, bench, deadlift, total, extra = {}) =>
  ({ athlete_id: 'synthetic-s', meet_date, meet_name, squat, bench, deadlift, total, meet_type: 'sbd', ...extra })
const flush = () => new Promise(resolve => setImmediate(resolve))

// Syntetisk klient: eq, order og limit som PostgREST; tabellen kan ændres mellem læsninger.
function syntheticClient(table) {
  return { from() {
    const call = { eq: [], limit: null }
    const query = {
      select() { return query }, eq(col, value) { call.eq.push([col, value]); return query },
      order() { return query }, limit(n) { call.limit = n; return query },
      then(resolve, reject) {
        let rows = table.filter(row => call.eq.every(([col, value]) => row[col] === value))
        rows = [...rows].sort((a, b) => (a.meet_date < b.meet_date ? 1 : a.meet_date > b.meet_date ? -1 : 0))
        if (call.limit != null) rows = rows.slice(0, call.limit)
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject)
      },
    }
    return query
  } }
}

async function mount(client) {
  const doc = sessionReactDocument()
  const host = doc.createElement('div'); doc.body.append(host)
  // Den lille testvindue har ingen hændelser; her sættes de, så en skærm-tilbage kan sendes.
  const listeners = new Map()
  Object.assign(doc.defaultView, {
    addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    removeEventListener: (type, fn) => listeners.set(type, (listeners.get(type) ?? []).filter(item => item !== fn)),
    dispatchEvent: event => { for (const fn of listeners.get(event.type) ?? []) fn(event); return true },
  })
  const globals = { window: doc.defaultView, IS_REACT_ACT_ENVIRONMENT: true }
  const prior = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const root = createRoot(host)
  await act(async () => {
    root.render(h(Analysis, { entropi2: true, now: '2026-11-18T12:00:00Z', athlete: { id: 'synthetic-s', competition_date: null },
      fremgangLogs: [], exerciseLogs: [], u3Client: client }))
    await flush(); await flush()
  })
  const items = () => Array.from(host.querySelectorAll('[data-analysis-meets] li')).map(li => li.textContent)
  const done = async () => {
    await act(async () => root.unmount())
    for (const [key, descriptor] of prior) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]
    }
  }
  return { items, done, view: doc.defaultView, act: fn => act(async () => { await fn(); await flush(); await flush() }) }
}

test('et nyt resultat ses, når atleten kommer tilbage til skærmen, uden genindlæsning', async () => {
  const table = [meet('2026-03-14', 'Syntetisk forårsstævne', 180, 120, 220, 520)]
  const view = await mount(syntheticClient(table))
  try {
    assert.equal(view.items().length, 1)
    table.push(meet('2026-09-20', 'Syntetisk efterårsstævne', 185, 122.5, 230, 538))
    await view.act(() => view.view.dispatchEvent(new Event("focus")))
    const items = view.items()
    assert.equal(items.length, 2)
    assert.match(items[0], /Syntetisk efterårsstævne/)
  } finally { await view.done() }
})

test('det femte stævne skjules ikke, når en dag har både atletens og coachens række', async () => {
  const table = []
  for (let day = 1; day <= 6; day++) table.push(meet(`2026-0${day}-10`, `Syntetisk stævne ${day}`, 150, 100, 200, 450, { entered_by: 'coach' }))
  table.push(meet('2026-06-10', 'Syntetisk stævne 6', 150, 100, 200, 450, { entered_by: 'athlete' }))
  const view = await mount(syntheticClient(table))
  try {
    const items = view.items()
    assert.equal(items.length, 5)
    assert.match(items[0], /Syntetisk stævne 6/)
    assert.match(items[4], /Syntetisk stævne 2/)
  } finally { await view.done() }
})

test('bænk-total sammenlignes ikke med SBD-total, men med forrige bænk', () => {
  const rows = meetRows([
    meet('2026-11-01', 'Syntetisk bænkstævne', null, 130, null, 130, { meet_type: 'bench' }),
    meet('2026-09-20', 'Syntetisk SBD', 185, 122.5, 230, 538),
    meet('2026-05-01', 'Syntetisk bænk før', null, 120, null, 120, { meet_type: 'bench' }),
  ])
  assert.equal(meetChange(rows[0], rows[1]), null)
  assert.match(meetChange(rows[0], rows[2]) ?? '', /Total \+10 kg/)
})

test('listen viser bænkens ændring mod forrige bænk, ikke mod SBD', async () => {
  const view = await mount(syntheticClient([
    meet('2026-11-01', 'Syntetisk bænkstævne', null, 130, null, 130, { meet_type: 'bench' }),
    meet('2026-09-20', 'Syntetisk SBD', 185, 122.5, 230, 538),
    meet('2026-05-01', 'Syntetisk bænk før', null, 120, null, 120, { meet_type: 'bench' }),
  ]))
  try {
    const items = view.items()
    assert.match(items[0], /Total \+10 kg siden forrige stævne/)
    assert.doesNotMatch(items[1], /siden forrige stævne/)
  } finally { await view.done() }
})
