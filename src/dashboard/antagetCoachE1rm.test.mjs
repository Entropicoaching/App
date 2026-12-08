// Ordre 3358: coachens e1RM (LogTab og AI-rapporten) bruger ikke sæt gemt som "Pas lavet".
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

// aiRapport.js har importer uden filendelse; en midlertidig kopi faar absolutte file-importer.
const kilde = fileURLToPath(new URL('./aiRapport.js', import.meta.url))
const tmp = mkdtempSync(join(tmpdir(), 'aiRapport3358-'))
const omskrevet = readFileSync(kilde, 'utf8').replace(/from '(\.[^']+)'/g, (_, spec) => {
  const abs = fileURLToPath(new URL(spec, pathToFileURL(kilde)))
  const fil = [abs, abs + '.js', abs + '.mjs'].find(f => existsSync(f) && /\.m?js$/.test(f)) || abs
  return `from '${pathToFileURL(fil).href}'`
})
writeFileSync(join(tmp, 'aiRapport.mjs'), omskrevet)
const { lavAiRapport } = await import(pathToFileURL(join(tmp, 'aiRapport.mjs')).href)
rmSync(tmp, { recursive: true, force: true })

const dag = new Date().toISOString().slice(0, 10)
const log = (n, weight, reps, note) => ({
  exercise_id: 'e1', set_number: n, weight, reps_completed: reps, rpe_actual: 8, rpe_planned: 8,
  skipped: false, note, logged_at: `${dag}T10:00:00Z`,
  exercises: { name: 'Squat', session_id: 's1', sets: 3, reps: '5', intensity: '@8', sessions: { title: 'Syntetisk', weeks: { week_number: 1 } } },
})

function rapport(logs) {
  let tekst = ''
  lavAiRapport({
    athleteLogs: logs, athletePRs: [], athleteReadiness: [], athleteWeightLogs: [], exerciseLibrary: [], meetResults: [],
    selectedAthlete: { id: 'a', name: 'Syntetisk atlet' }, setAiExportText: t => { tekst = t },
  }).generateAIReport(4)
  return tekst
}
const SEKTION = '── EST. 1RM-UDVIKLING (Epley'
const e1rmDel = t => t.split(SEKTION)[1]?.split('═══')[0] ?? ''

test('AI-rapport: antaget sæt giver ikke e1RM, men mærkes i sætteksten', () => {
  const t = rapport([log(1, 100, 5, 'Pas lavet'), log(2, 140, 5, null)])
  assert.match(t, /Sæt 1: 100kg × 5.*\(antaget, Pas lavet\)/)
  assert.doesNotMatch(t, /Sæt 2: 140kg × 5.*antaget/)
  assert.match(e1rmDel(t), /163/)   // 140 × (1 + 5/30)
  assert.doesNotMatch(e1rmDel(t), /117/)
})

test('AI-rapport: kun antagne sæt giver ingen e1RM-linje', () => {
  const t = rapport([log(1, 200, 3, 'Pas lavet')])
  assert.ok(!t.includes(SEKTION))
  assert.match(t, /antaget, Pas lavet/)
})

test('AI-rapport: rigtigt sæt uden mærke tæller som før', () => {
  const t = rapport([log(1, 100, 5, 'god')])
  assert.ok(t.includes(SEKTION))
  assert.doesNotMatch(t, /antaget/)
})

test('LogTab: sæt bærer antaget og e1RM/bedste udelukker dem', () => {
  const k = readFileSync(new URL('./LogTab.jsx', import.meta.url), 'utf8')
  assert.match(k, /antaget: erAntagetSaet\(log\)/)
  assert.match(k, /e\.sets\.filter\(s => !s\.skipped && !s\.antaget && \(s\.weight \|\| 0\) > 0 && erTungtSaet/)
})
