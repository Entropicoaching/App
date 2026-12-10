// Ordre 3553: AI-rapportens cutoff og sætdato følger dansk dag, ikke UTC. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

const kilde = fileURLToPath(new URL('./aiRapport.js', import.meta.url))
const tmp = mkdtempSync(join(tmpdir(), 'aiRapport3553-'))
const omskrevet = readFileSync(kilde, 'utf8').replace(/from '(\.[^']+)'/g, (_, spec) => {
  const abs = fileURLToPath(new URL(spec, pathToFileURL(kilde)))
  const fil = [abs, abs + '.js', abs + '.mjs'].find(f => existsSync(f) && /\.m?js$/.test(f)) || abs
  return `from '${pathToFileURL(fil).href}'`
})
writeFileSync(join(tmp, 'aiRapport.mjs'), omskrevet)
const { lavAiRapport } = await import(pathToFileURL(join(tmp, 'aiRapport.mjs')).href)
rmSync(tmp, { recursive: true, force: true })

const log = loggedAt => ({
  exercise_id: 'e1', set_number: 1, weight: 100, reps_completed: 5, rpe_actual: 8, rpe_planned: 8,
  skipped: false, note: null, logged_at: loggedAt,
  exercises: { name: 'Squat', session_id: 's1', sets: 3, reps: '5', intensity: '@8', sessions: { title: 'Syntetisk', weeks: { week_number: 1 } } },
})

function rapport(logs, nu) {
  const Rigtig = Date
  globalThis.Date = class extends Rigtig {
    constructor(...a) { a.length ? super(...a) : super(nu) }
    static now() { return new Rigtig(nu).getTime() }
  }
  try {
    let tekst = ''
    lavAiRapport({
      athleteLogs: logs, athletePRs: [], athleteReadiness: [], athleteWeightLogs: [], exerciseLibrary: [], meetResults: [],
      selectedAthlete: { id: 'a', name: 'Syntetisk atlet' }, setAiExportText: t => { tekst = t },
    }).generateAIReport(1)
    return tekst
  } finally { globalThis.Date = Rigtig }
}

test('sæt kl. 00:30 dansk tid (23:30 UTC dagen før) ligger på den danske dag og er med i vinduet', () => {
  // Nu = 18. marts. Cutoff dansk dag = 11. marts. Sæt 10. marts 23:30Z = 11. marts 00:30 dansk.
  const t = rapport([log('2026-03-10T23:30:00Z')], '2026-03-18T12:00:00Z')
  assert.match(t, /Syntetisk \[11\. mar/)
})

test('sæt kl. 23:30 dansk tid dagen før cutoff holdes stadig ude', () => {
  const t = rapport([log('2026-03-10T22:30:00Z')], '2026-03-18T12:00:00Z')
  assert.doesNotMatch(t, /Syntetisk \[/)
})

test('cutoff regnes fra dansk dag når UTC endnu er dagen før', () => {
  // 18. marts 00:30 dansk = 17. marts 23:30Z. Cutoff skal være 11. marts, ikke 10.
  const t = rapport([log('2026-03-10T12:00:00Z')], '2026-03-17T23:30:00Z')
  assert.doesNotMatch(t, /Syntetisk \[/)
})
