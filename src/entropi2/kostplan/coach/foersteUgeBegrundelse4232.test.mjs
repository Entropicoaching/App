// Ordre 4232: coachens råd "Ret dagene og send ugen." står ikke på den gemte version (som familien kan læse efter
// afsendelse) og vises kun for coachen, mens ugen er et udkast; også for uger gemt før 4232. Kun syntetiske rækker.
import test from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { plusDage, weekModel } from './claudeWeekModel.mjs'
import { claudeWeekView } from './ClaudeWeek.mjs'
import { foersteUgeInput } from './foersteUgeModel.mjs'

const uuid = n => `42320000-0000-4000-8000-${String(n).padStart(12, '0')}`
const athlete = { id: uuid(1), kcal_target: 2400, protein_target: 150, bodyweight: 80 }
const today = '2026-12-14', start = '2026-12-21'
const meals = [{ name: 'Morgenmad', portions: [{ foodId: 'havregryn', grams: 90 }] }]
const GAMMEL = 'Første uge ud fra kostønskerne (kan lide: kylling). Ret dagene og send ugen.'
const uge = ({ rationale, sent }) => {
  const plans = Array.from({ length: 7 }, (_, i) => ({ id: uuid(100 + i), athlete_id: athlete.id, valid_from: plusDage(start, i), status: sent ? 'godkendt' : 'forslag' }))
  const versions = plans.map((p, i) => ({ id: uuid(200 + i), plan_id: p.id, version_no: 1, effective_from: p.valid_from,
    basis_as_of: today, rationale, goal: 'vedligehold', intensity: 0.5, meals }))
  const approvals = sent ? versions.map(v => ({ version_id: v.id, plan_id: v.plan_id, athlete_id: athlete.id, approved_at: `${today}T09:00:00Z`, approval_kind: 'coach' })) : []
  return weekModel({ plans, versions, approvals, athlete, today })
}
const tekst = week => renderToStaticMarkup(claudeWeekView(week)).replace(/<[^>]+>/g, ' ')

test('4232: den gemte begrundelse for første uge har intet råd til coachen', () => {
  const { ind } = foersteUgeInput({ athlete, praefRow: { athlete_id: athlete.id, kan_lide: ['kylling'], ikke_lide: [], allergier: [], allergi_ord: [], budget_uge: 900, tid_pr_dag: 45, maaltider: 5 }, today })
  assert.match(ind.rationale, /^Første uge ud fra kostønskerne \(.*\)\.$/)
  assert.doesNotMatch(ind.rationale, /Ret dagene|send ugen/)
})

test('4232: rådet vises i udkastet, men ikke efter afsendelse (heller ikke for en uge gemt før 4232)', () => {
  const udkast = uge({ rationale: GAMMEL, sent: false })
  assert.equal(udkast.status, 'udkast')
  assert.match(tekst(udkast), /Første uge ud fra kostønskerne \(kan lide: kylling\)\. Ret dagene og send ugen\./)
  const sendt = uge({ rationale: GAMMEL, sent: true })
  assert.equal(sendt.status, 'sendt')
  assert.match(tekst(sendt), /Første uge ud fra kostønskerne \(kan lide: kylling\)\./)
  assert.doesNotMatch(tekst(sendt), /Ret dagene|send ugen\./)
  // Andre uger fra Claude viser deres begrundelse som før.
  assert.match(tekst(uge({ rationale: 'Syntetisk uge med mere kulhydrat.', sent: true })), /Syntetisk uge med mere kulhydrat\./)
})
