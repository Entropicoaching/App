// Ordre 3054: næste uge med ét tryk under check-in-kortet på Oversigt, ad Programs egen kopivej.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { naesteUgeStatus, sendNaesteUge, sendtTekst, NaesteUgeVisning } from './NaesteUgeLinje.mjs'

const SOENDAG = '2026-12-06'
const uge = (id, week_number, start_date, pas = 3) => ({ id, athlete_id: 'synthetic-a', week_number, start_date, block_name: 'Blok A', coach_note: null, block_description: null,
  sessions: Array.from({ length: pas }, (_, i) => ({ id: `${id}-s${i}`, title: `Pas ${i + 1}`, session_order: i + 1, weekday: i * 2,
    exercises: [{ id: `${id}-s${i}-e1`, name: 'Squat', sets: 4, reps: '5', intensity: 'RPE 7', note: null, exercise_order: 1, recommended_weight: 100 },
      { id: `${id}-s${i}-e2`, name: 'Roning', sets: 3, reps: '10', intensity: null, note: null, exercise_order: 2, recommended_weight: null }] })) })
const tekst = el => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const vis = (status, state = { kind: 'idle' }) => tekst(createElement(NaesteUgeVisning, { status, state, onSend() {}, onRetryRead() {}, onOpenProgram() {} }))

function fakeClient({ failOn } = {}) {
  const inserts = [], deletes = []
  let n = 0
  return { inserts, deletes, from(table) {
    return {
      insert(row) {
        inserts.push({ table, row })
        const result = failOn === table ? { data: null, error: { message: 'nej' } } : { data: { id: `${table}-${++n}`, ...row }, error: null }
        return { select: () => ({ single: async () => result }), then: (yes, no) => Promise.resolve(result).then(yes, no) }
      },
      delete() { return { eq: async (col, id) => { deletes.push({ table, id }); return { error: null } } } },
    }
  } }
}

test('mangler næste uge: statuslinje fra 7. dec. og én knap', () => {
  const status = naesteUgeStatus([uge('w1', 1, '2026-11-30')], SOENDAG)
  assert.equal(status.kind, 'mangler')
  assert.equal(status.text, 'Næste uge mangler, fra 7. dec.')
  assert.equal(status.kilde.id, 'w1')
  const out = vis(status)
  assert.match(out, /Næste uge mangler, fra 7\. dec\./)
  assert.match(out, /Send næste uge som sidste/)
  assert.doesNotMatch(out, /Prøv igen/)
})

test('næste uge er sendt: kun statuslinjen, ingen knap', () => {
  const status = naesteUgeStatus([uge('w1', 1, '2026-11-30'), uge('w2', 2, '2026-12-07')], SOENDAG)
  assert.equal(status.kind, 'sendt')
  const out = vis(status)
  assert.equal(out, 'Næste uge er sendt, til og med 13. dec.')
})

test('kopien ville lande på en forkert mandag: ingen kopiknap, kun Ret i Program', () => {
  const status = naesteUgeStatus([uge('w1', 1, '2026-11-16')], SOENDAG)
  assert.equal(status.kind, 'mangler')
  assert.equal(status.kilde, null)
  const out = vis(status)
  assert.doesNotMatch(out, /Send næste uge/)
  assert.match(out, /Ret i Program/)
})

test('kopi skriver én uge med samme antal pas og øvelser, startdato 7. dec.', async () => {
  const weeks = [uge('w1', 1, '2026-11-30', 4)]
  const status = naesteUgeStatus(weeks, SOENDAG)
  const client = fakeClient()
  const week = await sendNaesteUge({ client, athleteId: 'synthetic-a', weeks, kilde: status.kilde })
  const nye = t => client.inserts.filter(i => i.table === t)
  assert.equal(nye('weeks').length, 1)
  assert.deepEqual(nye('weeks')[0].row, { athlete_id: 'synthetic-a', week_number: 2, block_name: 'Blok A', coach_note: null, block_description: null, start_date: '2026-12-07' })
  assert.equal(nye('sessions').length, 4)
  assert.deepEqual(nye('sessions').map(i => i.row.title), ['Pas 1', 'Pas 2', 'Pas 3', 'Pas 4'])
  assert.equal(nye('exercises').length, 8)
  assert.equal(nye('exercises')[0].row.recommended_weight, 100)
  assert.equal(client.deletes.length, 0)
  assert.equal(sendtTekst(week), 'Uge 2 sendt (7. dec. til 13. dec.)')
  const out = vis(status, { kind: 'sent', week })
  assert.match(out, /Uge 2 sendt \(7\. dec\. til 13\. dec\.\)/)
  assert.match(out, /Ret i Program/)
})

test('fejl i kopien rydder op og giver Prøv igen; fejl i læsningen giver Prøv igen', async () => {
  const weeks = [uge('w1', 1, '2026-11-30')]
  const status = naesteUgeStatus(weeks, SOENDAG)
  const client = fakeClient({ failOn: 'sessions' })
  await assert.rejects(sendNaesteUge({ client, athleteId: 'synthetic-a', weeks, kilde: status.kilde }), /Kopieringen fejlede/)
  assert.deepEqual(client.deletes.map(d => d.table), ['weeks'])
  const kopifejl = vis(status, { kind: 'copyError' })
  assert.match(kopifejl, /Ugen blev ikke sendt\. Prøv igen/)
  assert.doesNotMatch(kopifejl, /Send næste uge som sidste/)
  assert.match(vis(null, { kind: 'readError' }), /Næste uge kunne ikke læses\. Prøv igen/)
})

test('OversigtTab viser linjen under check-in-kortet i Entropi 2 og intet uden flaget', async () => {
  const { installCoachTabsFixture, baseProps, ready } = await import('../../dashboard/coachTabsFixture.mjs')
  installCoachTabsFixture({ realReact: true })
  const { calendarDay, addCalendarDays } = await import('../../calendarDate.js')
  const OversigtTab = (await import('../../dashboard/OversigtTab.jsx')).default
  const today = calendarDay()
  const mandag = addCalendarDays(today, (8 - new Date(`${today}T00:00:00Z`).getUTCDay()) % 7)
  const weeks = ready([uge('w1', 1, addCalendarDays(mandag, -7))])
  const on = tekst(createElement(OversigtTab, baseProps({ coachTabCleanup: true, weeks })))
  assert.match(on, /Næste uge mangler, fra .* Send næste uge som sidste/)
  const off = tekst(createElement(OversigtTab, baseProps({ coachTabCleanup: false, weeks })))
  assert.doesNotMatch(off, /Næste uge/)
})
