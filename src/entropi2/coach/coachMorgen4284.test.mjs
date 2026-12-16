// Ordre 4284: coachens morgen ved 390 px. (1) En fjernet besked står ikke tilbage som "Også: 1 ulæst besked" på Forsiden.
// (2) Godkend og send står fast over bundmenuen på telefonen. (3) En sendt uge får Forsiden til at genlæse kalenderen.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fjernAftryk, medFjernet, udenFjernedeGrunde } from './coachFjern.mjs'
import { alsoLine } from './coachAttention.mjs'

const src = join(import.meta.dirname, '..', '..')
const log = { key: 'log:a1', reason: 'Ingen log i 3 dage', athlete: { id: 'a1' }, item: { kind: 'log' } }
const besked = { key: 'besked:a1', reason: '1 ulæst besked', athlete: { id: 'a1' }, item: { kind: 'message', createdAt: '2026-11-28T06:00:00Z', count: 1 } }
const raekke = { ...log, reasons: [log.reason, besked.reason], grunde: [log, besked] }

test('4284: fjernet besked forsvinder fra rækkens Også-linje', () => {
  assert.equal(alsoLine(raekke.reasons), 'Også: 1 ulæst besked')
  const efter = udenFjernedeGrunde(raekke, medFjernet({}, [besked]))
  assert.deepEqual(efter.reasons, ['Ingen log i 3 dage'])
  assert.equal(alsoLine(efter.reasons), null)
  assert.equal(efter.key, 'log:a1')
})

test('4284: rækkens egen grund fjernet, den næste bliver rækkens grund', () => {
  const efter = udenFjernedeGrunde(raekke, { [log.key]: fjernAftryk(log) })
  assert.equal(efter.key, 'besked:a1')
  assert.deepEqual(efter.reasons, ['1 ulæst besked'])
})

test('4284: intet fjernet eller ny besked efter fjern giver rækken uændret', () => {
  assert.equal(udenFjernedeGrunde(raekke, {}), raekke)
  const ny = { ...besked, item: { ...besked.item, count: 2 } }
  const r2 = { ...raekke, grunde: [log, ny] }
  assert.equal(udenFjernedeGrunde(r2, medFjernet({}, [besked])), r2)
  assert.equal(udenFjernedeGrunde(log, { [log.key]: fjernAftryk(log) }), log)
})

test('4284: Forsiden bruger udenFjernedeGrunde på Kræver dig i dag', () => {
  const kode = readFileSync(join(src, 'entropi2', 'coach', 'CoachScreen.mjs'), 'utf8')
  assert.match(kode, /udenFjernede\(model\.idag, fjernet\)\.map\(row => udenFjernedeGrunde\(row, fjernet\)\)/)
})

test('4284: Godkend og send står fast over bundmenuen på telefonen', () => {
  const kode = readFileSync(join(src, 'dashboard', 'ProgramTab.jsx'), 'utf8')
  assert.match(kode, /data-udkast-knapper="4284" style=\{\{[^}]*\.\.\.\(isMobile \? \{ position: 'fixed'[^}]*bottom: 'calc\(76px/)
})

test('4284: sendt uge genlæser kalenderen (begge veje i ProgramTab, lytter i effekterne)', () => {
  const tab = readFileSync(join(src, 'dashboard', 'ProgramTab.jsx'), 'utf8')
  assert.equal((tab.match(/dispatchEvent\(new CustomEvent\('entropi2:uge-gemt'/g) || []).length, 2)
  const eff = readFileSync(join(src, 'dashboard', 'useDashboardEffekter.js'), 'utf8')
  assert.match(eff, /addEventListener\('entropi2:uge-gemt', onUgeGemt\)[\s\S]*removeEventListener\('entropi2:uge-gemt', onUgeGemt\)/)
  assert.match(eff, /const onUgeGemt = \(\) => \{[\s\S]*?fetchCalendarWeeks\(ids\)[\s\S]*?fetchCalendarProgress\(ids\)/)
})
