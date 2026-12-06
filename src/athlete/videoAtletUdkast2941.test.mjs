// ORDRE 2941 (Marc 4. dec.: "teksten er for generisk og der står specefikt claude forslag? det var som i det skulle
// atleten ikke se"): atleten ser aldrig ordet Claude, AI eller et udkast, kun coachens delte feedback; udkastet til
// atleten nævner løft, reps, belastning og tal fra målingen. Syntetiske tal, ingen atletdata.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { atletFund, COACH_KIGGER, measuredFindings } from './atletVideoTracker.mjs'
import { feedbackText, threadFor } from '../entropi2/conversation/conversationModel.mjs'

const FORBUDT = /claude|\bai\b|udkast|kladde|UDKASTTEKST/i
const udkast = {
  works: [{ text: 'UDKASTTEKST Claude-forslag: sættet er målt' }],
  focus: [{ text: 'UDKASTTEKST fokus' }], next_set: [{ text: 'UDKASTTEKST næste' }],
}
const fund = [{ kind: 'works', summary: 'OK: vandret afvigelse 3.1 cm - stangen holder linjen' },
  { kind: 'focus', summary: 'FLAG: Claude-forslag til atleten' }]

test('atletens samtale: egen kladde viser kun kvitteringen, aldrig udkast, ai_draft eller Claude', () => {
  const row = { id: 'a1', athlete_id: 'atlet-1', status: 'draft', source_mode: 'athlete_submission',
    created_at: '2026-12-04T18:14:00Z', ai_draft: 'Claude-forslag: generisk tekst', athlete_feedback: udkast,
    findings: fund, session_context: { athlete_note: 'Tung dag' } }
  const text = feedbackText(row, 'athlete')
  assert.match(text, /afventer feedback/)
  assert.match(text, /Tung dag/)
  assert.doesNotMatch(text, FORBUDT)
  assert.equal(threadFor('atlet-1', [], [{ ...row, status: 'coach_approved', source_mode: 'coach' }]).length, 0,
    'coachens godkendte, ikke delte række står ikke i atletens samtale')
})

test('atletens tracker: uden delt feedback ingen fund, kun at coachen kigger på videoen', () => {
  const venter = atletFund({ status: 'coach_approved', athlete_feedback: null, findings: fund })
  assert.deepEqual(venter, { findings: [], waiting: COACH_KIGGER })
  assert.doesNotMatch(COACH_KIGGER, FORBUDT)
  // Ordre 2970: delt afgøres af status (coachens felt), ikke af athlete_feedback.
  const delt = atletFund({ status: 'shared', athlete_feedback: { reply: [{ text: 'Flot' }] }, findings: fund })
  assert.equal(delt.waiting, null)
  assert.deepEqual(delt.findings.map(item => item.text), ['vandret afvigelse 3.1 cm - stangen holder linjen'])
  assert.equal(measuredFindings([{ kind: 'focus', summary: 'OBS: AI-udkast' }]).length, 0)
})

test('atletens visninger har ingen synlig tekst med Claude eller AI', () => {
  for (const file of ['AtletVideoTracker.jsx', 'atletVideoTracker.mjs', 'videoFeedbackPlayback.mjs']) {
    const strings = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').split(/\r?\n/)
      .filter(line => !line.trim().startsWith('//')).join('\n').match(/'[^'\n]*'|`[^`]*`/g) || []
    assert.deepEqual(strings.filter(s => /claude|\bAI\b/i.test(s) && !s.includes('\\b')), [], file)
  }
})

const html = readFileSync(new URL('../../public/videocoach.html', import.meta.url), 'utf8')
const model = html.match(/\/\/ COACH_FEEDBACK_MODEL_START([\s\S]*?)\/\/ COACH_FEEDBACK_MODEL_END/)[1]
const konkret = html.match(/\/\/ ATLET_KONKRET_TEKST_START([\s\S]*?)\/\/ ATLET_KONKRET_TEKST_END/)[1]
const ctx = { AppData2Video: { enabled: () => false } }
vm.runInNewContext(`${model}\n${konkret}\nthis.buildCoachFeedback = buildCoachFeedback; this.vcAtletKonkretTekst = vcAtletKonkretTekst`, ctx)
const tekst = (lift, set, vals) => ctx.vcAtletKonkretTekst(ctx.buildCoachFeedback(lift, vals), { lift, ...set, vals })

test('udkastet til atleten nævner løft, reps, belastning og tal fra målingen', () => {
  const doed = tekst('Dødløft', { reps: 3, kg: 180 }, { driftCm: 3.2, lossPct: 24, dipPct: 40, lowConfPct: 2 })
  assert.match(doed.works, /^Dødløft, 3 reps på 180 kg: du holder .*3,2 cm vandret afvigelse/)
  assert.match(doed.focus, /24% fartfald/)
  assert.match(doed.next, /stoppe sættet|reducere reps|længere pause/)
  const squat = tekst('Squat', { reps: 5, kg: null }, { driftCm: 2.1, lossPct: 7, lowConfPct: 1 })
  assert.match(squat.works, /^Squat, 5 reps: /)
  assert.match(squat.focus, /Ingen af målingerne peger på én ændring; farten faldt 7% fra første til sidste rep\./)
  assert.match(squat.next, /^Gentag samme plan på squat/)
  for (const out of [doed, squat]) for (const line of Object.values(out)) {
    assert.doesNotMatch(line, FORBUDT)
    assert.doesNotMatch(line, /Sættet er målt — brug videoen|–\)/)
  }
  assert.match(html, /works: \[\{ text: atletTekst\.works/)
  assert.match(html, /next_set: \[\{ text: atletTekst\.next/)
})
