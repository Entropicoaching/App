// Ordre 3842 (3450 del 2): kolonnelisten uden notes står ens alle steder, og ingen læsning af athletes beder om alle kolonner.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ATHLETE_COLUMNS, medNoterFra } from './atletKolonner.mjs'
import { ATLET_SELECT } from './tidligStart.js'

const src = new URL('./', import.meta.url)
const read = path => readFileSync(new URL(path, src), 'utf8')

test('kolonnelisten har ikke notes og står ordret i de tre læsefiler og URL-kodet i tidligStart', () => {
  const columns = ATHLETE_COLUMNS.split(', ')
  assert.equal(columns.includes('notes'), false)
  assert.equal(new Set(columns).size, columns.length)
  for (const file of ['athlete/laesninger.js', 'dashboard/laesninger.js', 'dashboard/baselineLaesninger.js']) {
    assert.ok(read(file).includes(`const ATLET_KOLONNER = '${ATHLETE_COLUMNS}'`), file)
  }
  assert.equal(ATLET_SELECT, columns.join('%2C'))
})

test('ingen kildefil læser athletes med select(*) eller tom .select()', () => {
  const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return /boundary-/.test(entry.name) ? [] : files(path)
    return /\.(js|mjs|jsx)$/.test(entry.name) && !/\.test\.|fixture|Fixture|Harness|Fake/.test(entry.name) ? [path] : []
  })
  const bad = []
  for (const file of files(fileURLToPath(src))) {
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(/from\(['"]athletes['"]\)[^\n]*/g)) {
      if (/\.select\(\s*(['"]\*['"])?\s*\)/.test(match[0])) bad.push(`${file}: ${match[0].slice(0, 120)}`)
    }
    if (/athletes\?select=\*/.test(text)) bad.push(`${file}: athletes?select=*`)
  }
  assert.deepEqual(bad, [])
})

test('medNoterFra beholder coachens noter fra den viste række, kun for samme atlet', () => {
  const shown = { id: 'syn-a', notes: 'Syntetisk note', notes_db: 'Rå', kcal_target: 1 }
  assert.deepEqual(medNoterFra({ id: 'syn-a', kcal_target: 2 }, shown), { id: 'syn-a', kcal_target: 2, notes: 'Syntetisk note', notes_db: 'Rå' })
  assert.deepEqual(medNoterFra({ id: 'syn-b', kcal_target: 2 }, shown), { id: 'syn-b', kcal_target: 2 })
  assert.deepEqual(medNoterFra({ id: 'syn-a', notes: 'Ny' }, shown), { id: 'syn-a', notes: 'Ny', notes_db: 'Rå' })
  assert.equal(medNoterFra(null, shown), null)
  assert.deepEqual(medNoterFra({ id: 'syn-a' }, { id: 'syn-a' }), { id: 'syn-a' })
})
