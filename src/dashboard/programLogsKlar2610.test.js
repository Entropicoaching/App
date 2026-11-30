import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ordre 2610: Programfanen skriver kun "Ingen registrerede sæt" og "% logget", naar logglaesningen er faerdig.
const kilde = readFileSync(new URL('./ProgramTab.jsx', import.meta.url), 'utf8')

test('ugens logkort og logget-procent venter paa faerdig logglaesning', () => {
  assert.match(kilde, /const logsReady = coachTabState\(athleteLogs, selectedAthlete\?\.id, coachTabCleanup\) === 'ready'/)
  assert.match(kilde, /logsReady \? <UgeFeedbackKort week=\{week\} athleteLogs=\{athleteLogs\} \/> : <CoachReadStatus value=\{athleteLogs\}/)
  assert.match(kilde, /logsReady && loggetProcent\(week, athleteLogs\)/)
  assert.doesNotMatch(kilde, /^\s*<UgeFeedbackKort week=\{week\} athleteLogs=\{athleteLogs\} \/>/m)
})
