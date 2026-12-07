// Ordre 2993: coachens valg gemmes i coach_mobility_choices_v1; læsere ser tabellen først og markøren som reserve.
import test from 'node:test'
import assert from 'node:assert/strict'
import { coachNotes, readCoachChoices, saveCoachChoicesTable, saveCoachNoteTextTable, withMobilityTable, withTableChoices } from './coachMobility.mjs'
import { WARMUP_BASE } from './mobilityCatalog.mjs'
import { restMobilityText } from './restMobility.mjs'

const coachId = 'c0000000-0000-4000-8000-000000000001'
const athleteId = 'a0000000-0000-4000-8000-000000000001'
const id = lift => WARMUP_BASE[lift][0].options[0].id
const mark = { Squat: { need: 'Mere dybde', ids: [id('Squat')] } }
const table = { Bænkpres: { need: 'Skulderposition', ids: [] } }
const athlete = (notes = null) => ({ id: athleteId, coach_id: coachId, notes })
const choicesOf = notes => readCoachChoices(true, athleteId, notes, WARMUP_BASE)

// Minimal klient: tabellen og athletes.notes i hukommelsen.
function client({ rows = [], notes = null, failTable = false, failNotes = false } = {}) {
  const state = { rows: [...rows], notes, calls: [] }
  const chain = (name, op, payload) => {
    state.calls.push([name, op])
    const api = {
      eq() { return api },
      is() { return api },
      select() { return api },
      async single() {
        if (name === 'coach_mobility_choices_v1') {
          if (failTable) return { data: null, error: { message: 'nej' } }
          const row = { ...payload }
          state.rows = [row, ...state.rows.filter(r => r.athlete_id !== row.athlete_id)]
          return { data: row, error: null }
        }
        if (failNotes) return { data: null, error: { message: 'nej' } }
        state.notes = payload.notes
        return { data: athlete(state.notes), error: null }
      },
      then(resolve) { resolve(failTable ? { data: null, error: { message: 'nej' } } : { data: state.rows, error: null }) },
    }
    return api
  }
  return { state, from: name => ({ select: () => chain(name, 'select'), upsert: payload => chain(name, 'upsert', payload), update: payload => chain(name, 'update', payload) }) }
}

test('tabellens valg vinder over markøren, og markøren er reserve uden række', async () => {
  const marked = athlete(coachNotes(athleteId, 'Note', mark, WARMUP_BASE))
  const merged = await withMobilityTable(client({ rows: [{ athlete_id: athleteId, choices: table }] }), marked)
  assert.deepEqual(choicesOf(merged.notes).choices, table)
  assert.equal(merged.notes_db, marked.notes)
  const reserve = await withMobilityTable(client({ rows: [] }), marked)
  assert.deepEqual(choicesOf(reserve.notes).choices, mark)
  const failed = await withMobilityTable(client({ failTable: true }), marked)
  assert.equal(failed.notes, marked.notes)
  const none = await withMobilityTable({ from() { throw Error('ingen tabel') } }, [marked])
  assert.equal(none[0].notes, marked.notes)
})

test('en tom række i tabellen fjerner et gammelt valg i markøren', () => {
  const marked = athlete(coachNotes(athleteId, 'Note', mark, WARMUP_BASE))
  const merged = withTableChoices(marked, { athlete_id: athleteId, choices: {} })
  assert.deepEqual(choicesOf(merged.notes).choices, {})
  assert.equal(merged.notes, 'Note')
})

test('række for en anden atlet bruges ikke, og et ugyldigt valg vises som ulæseligt', () => {
  const marked = athlete(coachNotes(athleteId, '', mark, WARMUP_BASE))
  assert.equal(withTableChoices(marked, { athlete_id: 'andet', choices: table }), marked)
  const bad = withTableChoices(marked, { athlete_id: athleteId, choices: { Squat: { need: 'x', ids: [] } } })
  assert.match(choicesOf(bad.notes).error, /kunne ikke læses/)
  assert.equal(withTableChoices(marked, { athlete_id: athleteId, choices: [] }), marked)
})

test('liste: hver atlet får sin egen række', async () => {
  const other = { ...athlete('Anden note'), id: 'a0000000-0000-4000-8000-000000000002' }
  const [first, second] = await withMobilityTable(client({ rows: [{ athlete_id: athleteId, choices: table }] }), [athlete(), other])
  assert.deepEqual(choicesOf(first.notes).choices, table)
  assert.equal(second.notes, 'Anden note')
})

test('coachen gemmer i tabellen (upsert på athlete_id), og noten får markøren med som reserve', async () => {
  const db = client({ notes: 'Note' })
  const result = await saveCoachChoicesTable({ library: WARMUP_BASE, enabled: true, client: db, coachId, athlete: athlete('Note'), choices: table })
  assert.equal(result.error, null)
  assert.deepEqual(db.state.rows[0].choices, table)
  assert.equal(db.state.rows[0].athlete_id, athleteId)
  assert.deepEqual(choicesOf(db.state.notes).choices, table)
  assert.deepEqual(choicesOf(result.athlete.notes).choices, table)
})

test('valget gemmes i tabellen, selv om noten ikke kan skrives', async () => {
  const db = client({ failNotes: true })
  const result = await saveCoachChoicesTable({ library: WARMUP_BASE, enabled: true, client: db, coachId, athlete: athlete('Note'), choices: table })
  assert.equal(result.error, null)
  assert.deepEqual(choicesOf(result.athlete.notes).choices, table)
  assert.equal(db.state.notes, null)
})

test('tabelfejl, anden coach og ugyldigt valg giver fejl uden at røre noten', async () => {
  const db = client({ failTable: true })
  assert.match((await saveCoachChoicesTable({ library: WARMUP_BASE, enabled: true, client: db, coachId, athlete: athlete(), choices: table })).error, /ikke gemt/)
  assert.equal(db.state.calls.some(([name]) => name === 'athletes'), false)
  assert.match((await saveCoachChoicesTable({ library: WARMUP_BASE, enabled: true, client: client(), coachId: 'x', athlete: athlete(), choices: table })).error, /ikke gemt/)
  assert.match((await saveCoachChoicesTable({ library: WARMUP_BASE, enabled: true, client: client(), coachId, athlete: athlete(), choices: { Squat: { need: 'x', ids: [] } } })).error, /ikke gemt/)
  assert.match((await saveCoachChoicesTable({ library: WARMUP_BASE, enabled: false, client: client(), coachId, athlete: athlete(), choices: table })).error, /slået fra/)
})

test('notetekst gemmes mod rå-noten, og tabellens valg følger med', async () => {
  const raw = coachNotes(athleteId, 'Gammel', mark, WARMUP_BASE)
  const shown = withTableChoices(athlete(raw), { athlete_id: athleteId, choices: table })
  const db = client({ notes: raw })
  const result = await saveCoachNoteTextTable({ enabled: true, client: db, coachId, athlete: shown, noteText: 'Ny', library: WARMUP_BASE })
  assert.equal(result.error, null)
  assert.equal(result.athlete.notes_db, db.state.notes)
  assert.deepEqual(choicesOf(result.athlete.notes).choices, table)
  assert.deepEqual(choicesOf(db.state.notes).choices, table)
  assert.match(db.state.notes, /^Ny/)
})

test('atletens hvile-forslag bruger tabellens valg', async () => {
  const merged = await withMobilityTable(client({ rows: [{ athlete_id: athleteId, choices: mark }] }), athlete('Note'))
  assert.match(restMobilityText({ enabled: true, athleteId, notes: merged.notes, coachEnabled: true }), /Din coachs fokus: mere dybde/)
  assert.equal(restMobilityText({ enabled: true, athleteId, notes: 'Note', coachEnabled: true }), null)
})
