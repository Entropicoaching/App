// Ordre 4277: efter en kg-ændring sender coachen med ét tryk ("Godkend og send"), panel og knap bruger samme ord
// (sende), og "Automatiske justeringer" bruger komma som resten af panelet. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { installCoachTabsFixture, expand, text, nodes, baseProps, ready, service } from './coachTabsFixture.mjs'
installCoachTabsFixture()
const { default: Program } = await import('./ProgramTab.jsx')
const { justeringTekst } = await import('./naesteUgeUdkast.js')
const button = (tree, label) => nodes(tree).find(node => node.type === 'button' && text(node.children).includes(label))
const uge = ready([{ id: 'synthetic-week', week_number: 1, sessions: [] }])

const udkast = (progression, changes = []) => ({ data: {
  draft: { start_date: '2026-12-21', source_week_id: 'synthetic-week', target_week_number: 2, target_week_id: null, progression_state_id: null,
    p_payload: { week: 2, sessions: [{ day: 'monday', label: 'Dag 1 Squat', exercises: [{ name: 'Squat', sets: [{ reps: 5, weight: 82.5 }] }] }] } },
  source_week: { week_number: 1, block_name: 'Base' }, changes, warnings: [], progression,
} })
const tilGodkendelse = { status: 'approval_required', can_commit: false, reasons: ['Kladden er ændret og skal godkendes igen.'], proposal: { expected_progression: { exercises: [] } } }

test('4277: efter kg-ændring er der ét tryk, "Godkend og send", som er aktivt', () => {
  const tree = expand(Program(baseProps({ weeks: uge, weekDraft: udkast(tilGodkendelse) })))
  const send = button(tree, 'Godkend og send')
  assert.ok(send, 'knappen "Godkend og send" mangler')
  assert.notEqual(send.props.disabled, true)
  assert.equal(button(tree, 'Godkend progressionstilstand'), undefined, 'ekstra godkend-tryk må ikke findes')
})

test('4277: ét tryk godkender først og sender så den godkendte kladde', async () => {
  const kald = []
  const original = udkast(tilGodkendelse)
  service.invoke = async (navn, { body }) => { kald.push(body); return { data: { week_number: 2 }, error: null } }
  const godkendt = { ...original.data.draft, progression_state_id: 'tilstand-1' }
  const tree = expand(Program(baseProps({ weeks: uge, weekDraft: original, setSendingDraft: () => {}, setWeekDraft: () => {}, fetchWeeks: () => {}, approveDraftProgressionState: async () => godkendt })))
  await button(tree, 'Godkend og send').props.onClick()
  const commit = kald.find(b => b.mode === 'commit')
  assert.ok(commit, 'ingen afsendelse')
  assert.equal(commit.payload.progression_state_id, 'tilstand-1')
})

test('4277: afvist godkendelse (fx manglende begrundelse) sender ikke', async () => {
  const kald = []
  service.invoke = async (navn, { body }) => { kald.push(body); return { data: {}, error: null } }
  const tree = expand(Program(baseProps({ weeks: uge, weekDraft: udkast(tilGodkendelse), setSendingDraft: () => {}, approveDraftProgressionState: async () => null })))
  await button(tree, 'Godkend og send').props.onClick()
  assert.equal(kald.length, 0)
})

test('4277: allerede godkendt udkast hedder stadig "Send til atleten"', () => {
  const tree = expand(Program(baseProps({ weeks: uge, weekDraft: udkast({ status: 'approved_for_draft', can_commit: true, reasons: [] }) })))
  assert.ok(button(tree, 'Send til atleten'))
  assert.equal(button(tree, 'Godkend og send'), undefined)
})

test('4277: panel og knap bruger samme ord for afsendelse', () => {
  const tree = expand(Program(baseProps({ weeks: uge, weekDraft: udkast({ status: 'approved_for_draft', can_commit: true, reasons: [] }) })))
  const panel = text(nodes(tree).find(n => n.props?.['data-udkast-dage'] === '4197'))
  assert.match(panel, /Udkastet er ikke sendt\. Atleten ser det først, når du sender/)
  assert.doesNotMatch(panel, /gemmer/)
})

test('4277: automatiske justeringer bruger komma og pil som resten af panelet', () => {
  assert.equal(justeringTekst('Squat: 80 -> 82.5 kg (+2.5kg (RPE 6.5 < plan))'), 'Squat: 80 → 82,5 kg (+2,5 kg (RPE 6,5 < plan))')
  assert.equal(justeringTekst('Uge 2 starter 21. december'), 'Uge 2 starter 21. december')
  const tree = expand(Program(baseProps({ weeks: uge, weekDraft: udkast({ status: 'approved_for_draft', can_commit: true, reasons: [] }, ['Squat: 80 -> 82.5 kg (+2.5kg)']) })))
  const t = text(tree)
  assert.match(t, /80 → 82,5 kg/)
  assert.doesNotMatch(t, /82\.5/)
})
