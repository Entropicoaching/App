// Ordre 3780 (3750 ikke rettet): efter genindlæsning må en halv kopi af næste uge ikke stå som sendt.
// Kopien lægger pas og øvelser i kildens rækkefølge og stopper ved første fejl, så en halv uge er et strengt forstykke af kildeugen.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { naesteUgeStatus, sendNaesteUge, NaesteUgeVisning } from './NaesteUgeLinje.mjs'

const SOENDAG = '2026-12-06'
const uge = (id, week_number, start_date, pas = 2, oevelser = 2) => ({ id, athlete_id: 'synthetic-a', week_number, start_date, block_name: 'Blok A', coach_note: 'Note', block_description: null,
  sessions: Array.from({ length: pas }, (_, i) => ({ id: `${id}-s${i}`, title: `Pas ${i + 1}`, session_order: i + 1, weekday: i * 2,
    exercises: Array.from({ length: oevelser }, (_, j) => ({ id: `${id}-s${i}-e${j}`, name: `Øvelse ${j + 1}`, sets: 3, reps: '5', intensity: null, note: null, exercise_order: j + 1, recommended_weight: null })) })) })
const tekst = el => renderToStaticMarkup(el).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
const vis = status => tekst(createElement(NaesteUgeVisning, { status, state: { kind: 'idle' }, onSend() {}, onRetryRead() {}, onOpenProgram() {} }))

// Gemmer alt, og den N'te øvelse afvises; sletningen fejler, så den halve uge bliver liggende som efter 3750.
function gemmendeKlient(afvisOevelse) {
  const rows = { weeks: [], sessions: [], exercises: [] }
  let n = 0, oevelser = 0
  return { rows, from(table) {
    return {
      insert(row) {
        const afvist = table === 'exercises' && ++oevelser === afvisOevelse
        const saved = { id: `${table}-${++n}`, ...row }
        if (!afvist) rows[table].push(saved)
        const result = afvist ? { data: null, error: { message: 'nej' } } : { data: saved, error: null }
        return { select: () => ({ single: async () => result }), then: (yes, no) => Promise.resolve(result).then(yes, no) }
      },
      delete() { return { eq: async () => ({ error: { message: 'nej' } }) } },
    }
  } }
}
// Som coachens genlæsning (laesninger.js fetchWeeks): uger med pas og øvelser sorteret efter rækkefølge.
const genlaes = rows => rows.weeks.map(w => ({ ...w, sessions: rows.sessions.filter(s => s.week_id === w.id)
  .sort((a, b) => a.session_order - b.session_order)
  .map(s => ({ ...s, exercises: rows.exercises.filter(e => e.session_id === s.id).sort((a, b) => a.exercise_order - b.exercise_order) })) }))

async function efterGenindlaesning(afvisOevelse) {
  const weeks = [uge('w1', 1, '2026-11-30')]
  const client = gemmendeKlient(afvisOevelse)
  await sendNaesteUge({ client, athleteId: 'synthetic-a', weeks, kilde: naesteUgeStatus(weeks, SOENDAG).kilde }).catch(() => null)
  return naesteUgeStatus([...weeks, ...genlaes(client.rows)], SOENDAG)
}

test('halv kopi efter genindlæsning (fejl midt i første pas): kun delvist sendt, ikke sendt', async () => {
  const status = await efterGenindlaesning(2)
  const out = vis(status)
  assert.doesNotMatch(out, /Næste uge er sendt/)
  assert.match(out, /Ugen blev kun delvist sendt\. Kontrollér ugen i Program, før du prøver igen\./)
  assert.match(out, /Ret i Program/)
  assert.doesNotMatch(out, /Send næste uge som sidste/)
})

test('halv kopi efter genindlæsning (andet pas mangler en øvelse): kun delvist sendt', async () => {
  const status = await efterGenindlaesning(4)
  assert.match(vis(status), /Ugen blev kun delvist sendt/)
})

test('hel kopi efter genindlæsning: Næste uge er sendt, uændret', async () => {
  const status = await efterGenindlaesning(99)
  assert.equal(status.kind, 'sendt')
  assert.equal(vis(status), 'Næste uge er sendt, til og med 13. dec.')
})

test('egen uge med færre pas, men anden blok eller ændret øvelse: sendt, ikke delvis', () => {
  const anden = { ...uge('w2', 2, '2026-12-07', 1, 1), block_name: 'Blok B' }
  assert.equal(vis(naesteUgeStatus([uge('w1', 1, '2026-11-30'), anden], SOENDAG)), 'Næste uge er sendt, til og med 13. dec.')
  const rettet = uge('w2', 2, '2026-12-07', 1, 1)
  rettet.sessions[0].exercises[0].name = 'Bænkpres'
  assert.equal(vis(naesteUgeStatus([uge('w1', 1, '2026-11-30'), rettet], SOENDAG)), 'Næste uge er sendt, til og med 13. dec.')
})

test('kilden er ikke ugen før (hul i ugenumre eller datoer): sendt, ikke delvis', () => {
  const springer = uge('w3', 3, '2026-12-07', 1, 1)
  assert.equal(vis(naesteUgeStatus([uge('w1', 1, '2026-11-30'), springer], SOENDAG)), 'Næste uge er sendt, til og med 13. dec.')
})
