// Ordre 3921: "Nyt siden sidst" pr. atlet. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { laesSidst, sidstNote, nextSidst, indlaesSidst, gemSidst } from './sidenSidst.mjs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteOverview from './AthleteOverview.mjs'

function client(tables, failing = []) {
  return { from: name => {
    const filters = []
    const q = {
      select: () => q,
      in: (k, v) => { filters.push(r => v.includes(r[k])); return q },
      gte: (k, v) => { filters.push(r => String(r[k]) >= v); return q },
      limit: async n => failing.includes(name) ? { data: null, error: { code: 'PGRST205' } }
        : { data: (tables[name] ?? []).filter(r => filters.every(f => f(r))).slice(0, n), error: null },
    }
    return q
  } }
}
const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
const SINCE = '2026-12-10T08:00:00.000Z'
const tables = {
  video_analyses: [{ athlete_id: 'syn-a', created_at: '2026-12-11T09:00:00Z' }, { athlete_id: 'syn-a', created_at: '2026-12-09T09:00:00Z' }],
  meal_logs: [{ athlete_id: 'syn-a', date: '2026-12-10' }, { athlete_id: 'syn-a', date: '2026-12-11' }, { athlete_id: 'syn-b', date: '2026-12-11' }],
  exercise_logs: [{ athlete_id: 'syn-b', logged_at: '2026-12-11T10:00:00Z' }],
  weekly_checkin_v1: [{ athlete_id: 'syn-a', sent_at: '2026-12-11T20:00:00Z' }],
}

test('tæller nyt pr. atlet i ét opslag pr. tabel og skriver en kort linje', async () => {
  const ud = await laesSidst(client(tables), ['syn-a', 'syn-b', 'syn-c'], SINCE)
  assert.deepEqual(ud['syn-a'], { video: 1, kost: 1, checkin: 1 })
  assert.deepEqual(ud['syn-b'], { kost: 1, traening: 1 })
  assert.equal(ud['syn-c'], undefined)
  assert.equal(sidstNote(ud['syn-a']), 'Nyt: 1 video, 1 kostlog, 1 check-in')
  assert.equal(sidstNote({ video: 2, traening: 3 }), 'Nyt: 2 videoer, 3 træningsdage')
  assert.equal(sidstNote(undefined), null)
})

test('manglende tabel eller fejl viser kun den del ikke, aldrig en fejl', async () => {
  const ud = await laesSidst(client(tables, ['video_analyses', 'meal_logs']), ['syn-a'], SINCE)
  assert.deepEqual(ud['syn-a'], { checkin: 1 })
  assert.deepEqual(await laesSidst(null, ['syn-a'], SINCE), {})
  assert.deepEqual(await laesSidst(client(tables), ['syn-a'], null), {})
})

test('tidspunktet gemmes pr. coach; første åbning og hurtig genåbning giver intet nyt', () => {
  const lager = memory()
  assert.equal(indlaesSidst('coach-1', lager), null)
  const foerste = nextSidst(null, '2026-12-12T08:00:00.000Z')
  assert.equal(foerste.since, null)
  gemSidst('coach-1', foerste.store, lager)
  const igen = nextSidst(indlaesSidst('coach-1', lager), '2026-12-12T08:10:00.000Z')
  assert.equal(igen.since, '2026-12-12T08:00:00.000Z')
  const dagen = nextSidst({ since: '2026-12-12T08:00:00.000Z', seenAt: '2026-12-12T08:10:00.000Z' }, '2026-12-13T08:00:00.000Z')
  assert.equal(dagen.since, '2026-12-12T08:10:00.000Z')
  assert.equal(nextSidst({ since: '2026-01-01T00:00:00.000Z', seenAt: '2026-01-01T00:00:00.000Z' }, '2026-12-13T08:00:00.000Z').since, '2026-11-29T08:00:00.000Z')
  assert.equal(indlaesSidst('', lager), null)
})

test('linjen står i atletlisten, men fortrænger ikke en vigtigere note eller set-status', () => {
  const day = '2026-11-28'
  const athletes = ['a', 'b', 'c'].map((x, i) => ({ id: `o-${i + 1}`, name: `Syntetisk ${x}`, user_id: `u-${i + 1}`, status: 'active', snooze_until: null }))
  athletes[1] = { ...athletes[1], status: 'ferie', vacation_until: '2026-12-05' }
  const week = (id, n) => ({ id: `w-${id}-${n}`, athlete_id: id, week_number: n, block_name: 'Base', start_date: n === 1 ? '2026-11-23' : '2026-11-30', exercise_count: 3 })
  const context = { day, athletes, plans: Object.fromEntries(athletes.map(a => [a.id, [week(a.id, 1), week(a.id, 2)]])), calendarReady: true, complete: true,
    logs: { usable: true, complete: true, rows: [] }, actions: [], idag: [] }
  const sidst = { 'o-1': { video: 2 }, 'o-2': { video: 1 }, 'o-3': { checkin: 1 } }
  const html = renderToStaticMarkup(h(AthleteOverview, { context, sidst, laest: { 'o-3': { kost: { seen: 'ikke' } } } }))
  assert.match(html, /data-u11-note="o-1"[^>]*>Nyt: 2 videoer</)
  assert.match(html, /Ferie til 5\/12/, 'ferie-noten bliver stående')
  assert.doesNotMatch(html, /Nyt: 1 video/)
  assert.match(html, /Kostuge: Ikke læst endnu/, 'set-status går foran')
  assert.doesNotMatch(html, /Nyt: check-in/)
  assert.doesNotMatch(renderToStaticMarkup(h(AthleteOverview, { context })), /Nyt:/)
})
