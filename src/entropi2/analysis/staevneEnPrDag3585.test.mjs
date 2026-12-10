// Ordre 3585: har en stævnedag både atletens og coachens række (meet_results_en_pr_dag), vises dagen én gang,
// med coachens tal, og ændringslinjen måles mod det forrige stævne, ikke mod dagens anden række.
// Ægte React og ægte Analysis med rækkerne fra værten som i AthleteView (select('*')); kun syntetiske data.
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

// Værtens rækkefølge: meet_date faldende; samme dag i databasens rækkefølge.
const older = meet('2026-03-14', 'Syntetisk forårsstævne', 180, 120, 220, 520, 'coach')
const athleteRow = meet('2026-09-20', null, 185, 120, 225, 530, 'athlete')
const coachRow = meet('2026-09-20', 'Syntetisk efterårsstævne', 185, 122.5, 230, 537.5, 'coach')

test('atletens og coachens række samme dag giver ét stævne med coachens tal', async () => {
  for (const rows of [[athleteRow, coachRow, older], [coachRow, athleteRow, older]]) {
    const list = await items(rows)
    assert.equal(list.length, 2, 'dagen står kun én gang')
    assert.match(list[0], /20\.09\.2026\s+· Syntetisk efterårsstævne/)
    assert.match(list[0], /Total 537,5 kg/)
    assert.doesNotMatch(list.join('\n'), /Total 530 kg|uændret|\+7,5/)
    assert.match(list[0], /Total \+17,5 kg siden forrige stævne \(SQ \+5 · BP \+2,5 · DL \+10\)/)
    assert.match(list[1], /14\.03\.2026\s+· Syntetisk forårsstævne/)
  }
})

test('dobbeltrækker æder ikke pladserne blandt de 5 nyeste', () => {
  const rows = [coachRow, athleteRow,
    meet('2026-08-01', 'C', 1, 1, 1, 3, 'coach'), meet('2026-08-01', null, 1, 1, 1, 3, 'athlete'),
    meet('2026-06-01', 'B', 1, 1, 1, 3, 'coach'), meet('2026-05-01', 'A', 1, 1, 1, 3, 'coach'), older]
  assert.deepEqual(meetRows(rows).map(row => row.day), ['2026-09-20', '2026-08-01', '2026-06-01', '2026-05-01', '2026-03-14'])
})

test('uden entered_by (ældre skema) står dagen stadig én gang, første række vinder', () => {
  const strip = ({ entered_by, ...row }) => row
  assert.deepEqual(meetRows([strip(coachRow), strip(athleteRow), strip(older)]).map(row => [row.day, row.total]),
    [['2026-09-20', 537.5], ['2026-03-14', 520]])
})
