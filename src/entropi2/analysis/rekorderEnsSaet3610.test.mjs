// ORDRE 3610 (3585 TJEK fund 3): fremgangLogsQuery skal hente id og set_number,
// så to sæt med samme øvelse og samme logged_at ikke falder sammen i uniqueLogs.
// Den falske klient giver kun de kolonner, som select beder om, ligesom Supabase.
import test from 'node:test'
import assert from 'node:assert/strict'
import { fremgangLogsQuery } from '../../fremgangLogs.js'
import { adaptPublicContract } from './publicContract.mjs'
import { personalRecords } from './personalRecords.mjs'

const now = new Date('2026-11-01T12:00:00Z')
const at = '2026-10-20T10:00:00.000Z'
const exercises = { name: 'Squat', sessions: { weeks: { block_name: 'Styrke' } } }
const row = (id, set_number, weight, reps) => ({ id, athlete_id: 'a1', exercise_id: 'ex-1',
  set_number, weight, reps_completed: reps, rpe_actual: null, note: null, skipped: false,
  logged_at: at, exercises })

function columns(select) {
  const out = []; let depth = 0, cur = ''
  for (const ch of select) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
  }
  if (cur.trim()) out.push(cur.trim())
  return out.map(c => c.split('(')[0].trim())
}

async function hent(db) {
  let cols = []
  const b = {
    select(s) { cols = columns(s); return b }, eq() { return b }, gt() { return b },
    order() { return b }, limit() { return b }, range() { return b },
    then(res) { res({ data: db.map(r => Object.fromEntries(cols.map(c => [c, r[c]]))), error: null }) },
  }
  return (await fremgangLogsQuery({ from: () => b }, 'a1', { fra: 0, til: 999 })).data
}

test('query henter id og set_number', async () => {
  const [r] = await hent([row('l1', 1, 100, 3)])
  assert.equal(r.id, 'l1')
  assert.equal(r.set_number, 1)
})

test('to ens sæt i samme millisekund tæller begge', async () => {
  const fremgangLogs = await hent([row('l1', 1, 100, 3), row('l2', 2, 100, 3)])
  assert.equal(adaptPublicContract({ fremgangLogs }, now).rows.length, 2)
})

test('rekorden forsvinder ikke ved to forskellige sæt i samme millisekund', async () => {
  const fremgangLogs = await hent([row('l1', 1, 120, 2), row('l2', 2, 100, 3)])
  assert.equal(adaptPublicContract({ fremgangLogs }, now).rows.length, 2)
  const squat = personalRecords({ fremgangLogs }, now).lifts.find(l => l.heaviest.weight === 120)
  assert.ok(squat, 'tungeste sæt 120 kg skal stå som rekord')
})
