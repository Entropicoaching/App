// Ordre 3750 (3725 fund 4): fejler både kopien og oprydningen, må en delvis uge ikke stå som sendt på Oversigt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as linje from './NaesteUgeLinje.mjs'

const { naesteUgeStatus, sendNaesteUge, NaesteUgeVisning } = linje
const SOENDAG = '2026-12-06'
const uge = (id, week_number, start_date, pas = 2, oevelser = 2) => ({ id, athlete_id: 'synthetic-a', week_number, start_date, block_name: 'Blok A', coach_note: null, block_description: null,
  sessions: Array.from({ length: pas }, (_, i) => ({ id: `${id}-s${i}`, title: `Pas ${i + 1}`, session_order: i + 1, weekday: i * 2,
    exercises: Array.from({ length: oevelser }, (_, j) => ({ id: `${id}-s${i}-e${j}`, name: `Øvelse ${j + 1}`, sets: 3, reps: '5', intensity: null, note: null, exercise_order: j + 1, recommended_weight: null })) })) })
const tekst = el => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const vis = (status, state) => tekst(createElement(NaesteUgeVisning, { status, state, onSend() {}, onRetryRead() {}, onOpenProgram() {} }))
// Før 3750 kasserede onSend fejlen og satte altid { kind: 'copyError' }.
const fejlState = error => (linje.kopiFejlState ?? (() => ({ kind: 'copyError' })))(error)

// Anden øvelse afvises, og sletningen af den nye uge fejler også.
function delvisKlient() {
  let n = 0, oevelser = 0
  const deletes = []
  return { deletes, from(table) {
    return {
      insert(row) {
        const afvist = table === 'exercises' && ++oevelser === 2
        const result = afvist ? { data: null, error: { message: 'nej' } } : { data: { id: `${table}-${++n}`, ...row }, error: null }
        return { select: () => ({ single: async () => result }), then: (yes, no) => Promise.resolve(result).then(yes, no) }
      },
      delete() { return { eq: async (col, id) => { deletes.push({ table, id }); return { error: { message: 'nej' } } } } },
    }
  } }
}

test('delvis kopi: dansk fejllinje, og den genlæste halve uge står ikke som sendt', async () => {
  const weeks = [uge('w1', 1, '2026-11-30')]
  const status = naesteUgeStatus(weeks, SOENDAG)
  const client = delvisKlient()
  const fejl = await sendNaesteUge({ client, athleteId: 'synthetic-a', weeks, kilde: status.kilde }).then(() => null, e => e)
  assert.match(fejl?.message ?? '', /En delvis kopi kan være gemt/)
  assert.equal(client.deletes.length, 1)
  // Genlæsningen finder den halve uge (ét pas, én øvelse), og statusreglen kalder den sendt.
  const genlaest = naesteUgeStatus([...weeks, uge('w2', 2, '2026-12-07', 1, 1)], SOENDAG)
  assert.equal(genlaest.kind, 'sendt')
  const out = vis(genlaest, fejlState(fejl))
  assert.doesNotMatch(out, /Næste uge er sendt/)
  assert.match(out, /Ugen blev kun delvist sendt\. Kontrollér ugen i Program, før du prøver igen\./)
  assert.match(out, /Ret i Program/)
  assert.doesNotMatch(out, /Send næste uge som sidste/)
})

test('delvis kopi vinder også over en fejlet genlæsning', async () => {
  const fejl = new Error('Kopieringen fejlede. En delvis kopi kan være gemt. Kontrollér programmet.')
  const out = vis(null, fejlState(fejl))
  assert.match(out, /Ugen blev kun delvist sendt/)
})

test('helt ryddet fejl er uændret: Ugen blev ikke sendt og Prøv igen', async () => {
  const status = naesteUgeStatus([uge('w1', 1, '2026-11-30')], SOENDAG)
  const out = vis(status, fejlState(new Error('Kopieringen fejlede. Prøv igen.')))
  assert.match(out, /Ugen blev ikke sendt\. Prøv igen/)
  assert.doesNotMatch(out, /delvist/)
})
