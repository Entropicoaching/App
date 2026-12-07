import test from 'node:test'
import assert from 'node:assert/strict'
import { startHistorikDagsvagt } from './historikDagsskift.mjs'

function falskDokument() {
  const lyttere = new Set()
  return {
    visibilityState: 'visible',
    addEventListener: (_, f) => lyttere.add(f),
    removeEventListener: (_, f) => lyttere.delete(f),
    skift(tilstand) { this.visibilityState = tilstand; for (const f of [...lyttere]) f() },
    antal: () => lyttere.size,
  }
}

test('dagsskift plus synlig giver een genhentning, samme dag ingen', () => {
  const doc = falskDokument()
  let tid = new Date('2026-12-07T20:00:00Z'), kald = 0
  startHistorikDagsvagt({ doc, nu: () => tid, hent: () => { kald++ } })
  doc.skift('visible')
  assert.equal(kald, 0)
  tid = new Date('2026-12-07T22:30:00Z') // 23:30 dansk tid, samme dag
  doc.skift('visible')
  assert.equal(kald, 0)
  tid = new Date('2026-12-07T23:10:00Z') // 00:10 dansk tid, ny dag
  doc.skift('hidden')
  assert.equal(kald, 0)
  doc.skift('visible')
  assert.equal(kald, 1)
  doc.skift('visible')
  assert.equal(kald, 1)
})

test('afmonteret vagt henter intet og fjerner sig selv', () => {
  const doc = falskDokument()
  let tid = new Date('2026-12-07T10:00:00Z'), kald = 0, live = true
  startHistorikDagsvagt({ doc, nu: () => tid, aktiv: () => live, hent: () => { kald++ } })
  live = false
  tid = new Date('2026-12-08T10:00:00Z')
  doc.skift('visible')
  assert.equal(kald, 0)
  assert.equal(doc.antal(), 0)
})
