// Ordre 2965: Parathed i dag får én linje med dagens søvnkvalitet, vand, kost færdig og sult.
// Smerte gentages ikke; andre dage og andre atleter giver intet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dayNumbersOn } from '../entropi2/u7/coachDayPain.mjs'

const day = { athlete_id: 'synthetic-a', logged_date: '2026-12-05', pain: 6, sleep_quality: 4, water_ml: 2400, kost_done_at: '2026-12-05T19:00:00Z' }

test('alle fire tal i én linje uden smerte', () => {
  const line = dayNumbersOn(day, { athlete_id: 'synthetic-a', logged_date: '2026-12-05', hunger: 3 }, 'synthetic-a', '2026-12-05')
  assert.equal(line, 'Søvnkvalitet 4/5 · Vand 2400 ml · Kost færdig · Sult 3/5')
  assert.ok(!line.includes('Smerte'))
})

test('kun det der findes, og kun samme dag og samme atlet', () => {
  assert.equal(dayNumbersOn({ ...day, sleep_quality: null, water_ml: 0, kost_done_at: null }, null, 'synthetic-a', '2026-12-05'), null)
  assert.equal(dayNumbersOn({ ...day, sleep_quality: 7 }, { athlete_id: 'synthetic-a', logged_date: '2026-12-05', hunger: 9 }, 'synthetic-a', '2026-12-05'), 'Vand 2400 ml · Kost færdig')
  assert.equal(dayNumbersOn(day, null, 'synthetic-a', '2026-12-06'), null)
  assert.equal(dayNumbersOn(day, null, 'synthetic-b', '2026-12-05'), null)
  assert.equal(dayNumbersOn(null, { athlete_id: 'synthetic-a', logged_date: '2026-12-05', hunger: 2 }, 'synthetic-a', '2026-12-05'), 'Sult 2/5')
})

test('coachens dagstjek-læsning henter de nye kolonner, og Oversigten viser linjen', () => {
  const read = readFileSync(new URL('./laesninger.js', import.meta.url), 'utf8')
  assert.match(read, /select\('athlete_id, logged_date, pain, pain_location, sleep_quality, water_ml, kost_done_at'\)/)
  const tab = readFileSync(new URL('./OversigtTab.jsx', import.meta.url), 'utf8')
  assert.match(tab, /dayNumbersOn\(athleteReadiness\.dayPain, latestR, a\.id, latestR\.logged_date\)/)
  assert.match(tab, /Dagstal/)
})
