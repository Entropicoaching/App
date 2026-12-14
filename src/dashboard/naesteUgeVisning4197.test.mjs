// Ordre 4197: coachens udkastpanel viser næste uges dage, øvelser, sæt og kg, og en fejl fra
// draft-next-week bliver til en dansk sætning med hvad coachen kan gøre. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { installCoachTabsFixture, expand, text, nodes, baseProps, ready, service } from './coachTabsFixture.mjs'
installCoachTabsFixture()
const { default: Program } = await import('./ProgramTab.jsx')
const { INGEN_UGE, UDKAST_FEJL, ugeFindesTekst, udkastFejltekst } = await import('./naesteUgeUdkast.js')
const button = (tree, label) => nodes(tree).find(node => node.type === 'button' && text(node.children).includes(label))
const uge = ready([{ id: 'synthetic-week', week_number: 1, sessions: [] }])

async function generer(svar) {
  let draft
  service.invoke = async () => svar
  const tree = expand(Program(baseProps({ weeks: uge, setWeekDraft: value => { draft = value } })))
  await button(tree, 'Generér næste uge').props.onClick()
  return draft
}
const httpFejl = (status, error) => ({ data: null, error: { name: 'FunctionsHttpError', message: 'Edge Function returned a non-2xx status code', context: { status, json: async () => ({ error }) } } })

test('4197: ingen uge (rigtig edge-tekst og mockens tekst) giver dansk handling, ikke "Prøv igen"', async () => {
  assert.deepEqual(await generer(httpFejl(404, 'Ingen uger fundet for atleten')), { error: INGEN_UGE })
  assert.deepEqual(await generer(httpFejl(404, INGEN_UGE)), { error: INGEN_UGE })
  assert.match(INGEN_UGE, /Opret uge 1/)
})

test('4197: uge findes allerede giver handling; ukendt og teknisk fejl viser ingen rå detaljer', async () => {
  assert.deepEqual(await generer(httpFejl(409, 'Uge 3 findes allerede med indhold. Forecastet vil ikke overskrive den.')), { error: ugeFindesTekst('3') })
  assert.deepEqual(await generer(httpFejl(500, 'Uventet fejl: raw backend detail')), { error: UDKAST_FEJL })
  assert.equal(udkastFejltekst(500, 'Progressionstilstanden kunne ikke læses: raw'), UDKAST_FEJL)
  assert.doesNotMatch(udkastFejltekst(409, 'Uge 2 findes allerede med indhold.'), /—|–/)
})

test('4197: udkastpanelet viser dage, øvelser, sæt og kg og siger at intet er sendt', () => {
  const weekDraft = { data: {
    draft: { start_date: '2026-12-21', source_week_id: 'synthetic-week', target_week_number: 2, target_week_id: null, progression_state_id: null,
      p_payload: { week: 2, sessions: [
        { day: 'monday', label: 'Dag 1 Squat', exercises: [{ name: 'Squat', sets: [{ reps: 5, weight: 82.5 }, { reps: 5, weight: 82.5 }, { reps: 5, weight: 82.5 }], rpeTarget: 8 }] },
        { day: 'thursday', label: 'Dag 2 Bænk', exercises: [{ name: 'Bænkpres', sets: [{ reps: 6, weight: 50 }], rpeTarget: 7.5 }, { name: 'Planke', sets: [{}], reps: '30 s' }] },
      ] } },
    source_week: { week_number: 1, block_name: 'Base' }, changes: [], warnings: [],
    progression: { status: 'approval_required', can_commit: false, reasons: [] },
  } }
  const tree = expand(Program(baseProps({ weeks: uge, weekDraft })))
  const panel = nodes(tree).find(n => n.props?.['data-udkast-dage'] === '4197')
  assert.ok(panel, 'panelet med dage mangler')
  const t = text(panel)
  assert.match(t, /Mandag\s+·\s+Dag 1 Squat/)
  assert.match(t, /Squat: 3 × 5 · 82,5 kg · RPE 8/)
  assert.match(t, /Torsdag\s+·\s+Dag 2 Bænk/)
  assert.match(t, /Bænkpres: 1 × 6 · 50 kg · RPE 7,5/)
  assert.match(t, /Planke: 1 × 30 s/)
  assert.match(t, /Udkastet er ikke sendt/)
  assert.equal(button(tree, 'Send til atleten').props.disabled, true)
})
