// Ordre 3522: AI-rapportens readiness-gennemsnit og afkortede vægt/readiness-hentninger.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

// aiRapport.js har importer uden filendelse; en midlertidig kopi faar absolutte file-importer.
const kilde = fileURLToPath(new URL('./aiRapport.js', import.meta.url))
const tmp = mkdtempSync(join(tmpdir(), 'aiRapport3522-'))
const omskrevet = readFileSync(kilde, 'utf8').replace(/from '(\.[^']+)'/g, (_, spec) => {
  const abs = fileURLToPath(new URL(spec, pathToFileURL(kilde)))
  const fil = [abs, abs + '.js', abs + '.mjs'].find(f => existsSync(f) && /\.m?js$/.test(f)) || abs
  return `from '${pathToFileURL(fil).href}'`
})
writeFileSync(join(tmp, 'aiRapport.mjs'), omskrevet)
const { lavAiRapport } = await import(pathToFileURL(join(tmp, 'aiRapport.mjs')).href)
rmSync(tmp, { recursive: true, force: true })

const dagFoer = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10) }

function rapport({ readiness = [], weight = [] }, uger = 4) {
  let tekst = ''
  lavAiRapport({
    athleteLogs: [], athletePRs: [], athleteReadiness: readiness, athleteWeightLogs: weight, exerciseLibrary: [], meetResults: [],
    selectedAthlete: { id: 'a', name: 'Syntetisk atlet' }, setAiExportText: t => { tekst = t },
  }).generateAIReport(uger)
  return tekst
}

test('Gns. readiness tæller kun check-ins med score', () => {
  const tekst = rapport({ readiness: [
    { logged_date: dagFoer(2), readiness_score: 80, sleep_hours: 8 },
    { logged_date: dagFoer(1), readiness_score: null, sleep_hours: 7 },
  ] })
  assert.match(tekst, /Gns\. readiness:\s+80\/100 \(1 check-ins\)/)
})

test('Gns. readiness udelades helt, når ingen check-in har score', () => {
  const tekst = rapport({ readiness: [{ logged_date: dagFoer(1), readiness_score: null }] })
  assert.doesNotMatch(tekst, /Gns\. readiness/)
})

test('Score 0 er en måling og tæller med', () => {
  const tekst = rapport({ readiness: [
    { logged_date: dagFoer(2), readiness_score: 0 },
    { logged_date: dagFoer(1), readiness_score: 60 },
  ] })
  assert.match(tekst, /Gns\. readiness:\s+30\/100 \(2 check-ins\)/)
})

// laesninger.js henter de 90 nyeste rækker, nyeste først.
const daglig = (n, felt, lav) => Array.from({ length: n }, (_, i) => lav(dagFoer(i)))

test('16 uger med 90 daglige vægt- og readinessrækker giver en BEMÆRK-linje for hver', () => {
  const weight = daglig(90, 'logged_at', d => ({ logged_at: d, weight: 80 }))
  const readiness = daglig(90, 'logged_date', d => ({ logged_date: d, readiness_score: 70 }))
  const tekst = rapport({ weight, readiness }, 16)
  assert.match(tekst, /BEMÆRK: kropsvægt er afkortet ved 90 målinger/)
  assert.match(tekst, /BEMÆRK: readiness er afkortet ved 90 check-ins/)
})

test('Ingen BEMÆRK, når de 90 rækker dækker hele perioden', () => {
  const weight = daglig(90, 'logged_at', d => ({ logged_at: d, weight: 80 }))
  const readiness = daglig(90, 'logged_date', d => ({ logged_date: d, readiness_score: 70 }))
  const tekst = rapport({ weight, readiness }, 8)
  assert.doesNotMatch(tekst, /BEMÆRK: kropsvægt/)
  assert.doesNotMatch(tekst, /BEMÆRK: readiness/)
})

test('Grænsen i rapporten er den samme som hentegrænsen i laesninger.js', () => {
  const laes = readFileSync(fileURLToPath(new URL('./laesninger.js', import.meta.url)), 'utf8')
  const krop = name => laes.slice(laes.indexOf(`async function ${name}(`), laes.indexOf('\n  async function', laes.indexOf(`async function ${name}(`) + 1))
  assert.match(krop('fetchAthleteWeightLogs'), /\.limit\(RECENT_ROWS_LIMIT\)/)
  assert.equal(krop('fetchAthleteReadiness').match(/\.limit\(RECENT_ROWS_LIMIT\)/g)?.length, 2)
})
