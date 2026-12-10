// Ordre 3699: en vægtrække, der lander to gange efter timeout og "Prøv igen" (plan 3377 fund 5),
// må ikke skjule hele vægtafsnittet i coachens ugeevaluering. Ens rækker samme dag tæller som én vejning;
// forskellige vægte samme dag forbliver ukendte som før. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readAnalyseWeek, analyseWeekSnapshot } from './analyseUgeData.mjs'
import { evaluateCoachWeek } from '../entropi2/tracking/coachuge/evaluate.mjs'

const scope = { coachId: 'synthetic-coach', athleteId: 'synthetic-athlete', asOf: '2026-11-14' }
function client(weightRows) {
  return { from(table) {
    const query = Object.fromEntries(['select', 'eq', 'gte', 'lte', 'lt', 'order', 'limit'].map(m => [m, () => query]))
    query.then = (yes, no) => Promise.resolve({ data: table === 'weight_logs' ? weightRows : [] }).then(yes, no)
    return query
  } }
}
// 14 dage: 80 kg den første uge, 82 kg den sidste, altså +2,5 % og et vægtflag.
const days = Array.from({ length: 14 }, (_, i) => ({ id: `w${i}`, athlete_id: scope.athleteId,
  logged_at: `2026-11-${String(i + 1).padStart(2, '0')}`, weight: i < 7 ? 80 : 82 }))
const weightSection = async rows => {
  const model = evaluateCoachWeek({ enabled: true, data: analyseWeekSnapshot(await readAnalyseWeek(client(rows), scope)) })
  return { section: model.sections.find(s => s.id === 'weight'), flags: model.flags.map(f => f.id) }
}

test('uden dubletter vises vægtafsnittet med flag (kontrol)', async () => {
  const { section, flags } = await weightSection(days)
  assert.equal(section.state, 'ready')
  assert.equal(section.dataBasis.sampleCount, 14)
  assert.ok(flags.includes('weight'))
})

test('samme vejning landet to gange samme dag skjuler ikke vægtafsnittet', async () => {
  const rows = [...days.slice(0, 10), { ...days[9], id: 'w9-retry' }, ...days.slice(10)]
  const { section, flags } = await weightSection(rows)
  assert.equal(section.state, 'ready')
  assert.equal(section.dataBasis.sampleCount, 14)
  assert.ok(flags.includes('weight'))
})

test('to forskellige vægte samme dag giver stadig intet falsk flag', async () => {
  const rows = [...days.slice(0, 10), { ...days[9], id: 'w9-other', weight: 95 }, ...days.slice(10)]
  const { section, flags } = await weightSection(rows)
  assert.notEqual(section.state, 'ready')
  assert.ok(!flags.includes('weight'))
})
