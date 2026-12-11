import test from 'node:test'
import assert from 'node:assert/strict'
import { lavProfilTal } from './profilTal.js'

// Ordre 3460: "kg siden forrige uge" hos coachen må ikke afhænge af klokkeslættet.
// logged_at er en ren dato; new Date('YYYY-MM-DD') er UTC midnat og blev sammenlignet med et lokalt klokkeslæt,
// så vejningen for 7 dage siden skiftede uge omkring dansk midnat. Syntetiske tal.
const RealDate = Date
function at(iso, run) {
  globalThis.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [iso])) }
    static now() { return new RealDate(iso).getTime() }
  }
  try { return run() } finally { globalThis.Date = RealDate }
}
const logs = [
  { logged_at: '2026-12-09', weight: 82 },
  { logged_at: '2026-12-02', weight: 78 },
  { logged_at: '2026-11-30', weight: 80 },
]
const trend = iso => at(iso, () => lavProfilTal({ athleteLogs: [], athleteWeightLogs: logs }).weightTrend)

test('3460: vægttrenden er den samme kl. 00:30 og kl. 14 samme danske dag', () => {
  assert.equal(trend('2026-12-09T14:00:00+01:00'), 3)
  assert.equal(trend('2026-12-09T00:30:00+01:00'), 3)
})

test('3460: dag 0 til 6 er denne uge, dag 7 til 13 forrige uge, dag 14 tæller ikke', () => {
  const rows = [
    { logged_at: '2026-12-03', weight: 81 },
    { logged_at: '2026-12-02', weight: 79 },
    { logged_at: '2026-11-26', weight: 77 },
    { logged_at: '2026-11-25', weight: 60 },
  ]
  for (const iso of ['2026-12-09T00:10:00+01:00', '2026-12-09T23:50:00+01:00']) {
    assert.equal(at(iso, () => lavProfilTal({ athleteLogs: [], athleteWeightLogs: rows }).weightTrend), 3)
  }
})
