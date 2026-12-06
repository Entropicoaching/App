// ORDRE 2970 (rest fra 2941 og 2950p FAIL, plan\2941\KONTROL.md): hver kanal, hvor atleten ser coachens videosvar,
// afgør delt ud fra status (coachens felt) og viser kun delt tekst gennem ét fælles ordfilter. Syntetiske tekster.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { atletFund, COACH_KIGGER } from './atletVideoTracker.mjs'
import { rensDeltTekst, rensDeltVideo, deltFokus, udkastOrd } from './atletDeltTekst.mjs'
import { feedbackText, threadFor } from '../entropi2/conversation/conversationModel.mjs'
import { readSharedInboxVideos } from '../indbakke2.mjs'

const FORBUDT = /claude|\bai\b|udkast|kladde|forslag/i
const kilde = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const fund = [{ kind: 'works', summary: 'OK: vandret afvigelse 3.1 cm' }]
const udkast = { works: [{ text: 'Sættet er målt' }], focus: [{ text: 'Fartfald 24%' }] }
const blandet = {
  reply: [{ text: 'Flot sæt, brystet op' }, { text: 'Claude-forslag: hold ryggen' }],
  works: [{ text: 'AI: stangen holder linjen' }, { text: 'Stangen holder linjen' }],
  focus: [{ text: 'Udkastet siger fartfald' }], next_set: [{ text: 'Mit forslaget er færre reps' }, { text: 'Tre reps på 180 kg' }],
  talesvar: { id: 'tale-1', duration_ms: 60000, focus: 'Kladde: brystet op' },
  coachvideo: { id: 'klip-1', duration_ms: 20000, focus: 'Brystet op ud af hullet' },
}

test('tracker: delt afgøres af status, ikke af athlete_feedback, som kladden selv bærer', () => {
  assert.deepEqual(atletFund({ status: 'coach_approved', athlete_feedback: udkast, findings: fund }),
    { findings: [], waiting: COACH_KIGGER }, 'coach_approved med udkast i athlete_feedback er ikke delt')
  assert.deepEqual(atletFund({ athlete_feedback: udkast, findings: fund }), { findings: [], waiting: COACH_KIGGER },
    'ukendt status er ikke delt, uanset athlete_feedback')
  assert.deepEqual(atletFund({ athlete_feedback: udkast, findings: fund }, 'draft').waiting, COACH_KIGGER)
  assert.equal(atletFund({ athlete_feedback: null, findings: fund }, 'shared').findings.length, 1,
    'kortets kilde er delt: fund vises, også når coachen delte uden tekst')
  assert.equal(atletFund({ status: 'coach_approved', findings: fund }, 'shared').waiting, COACH_KIGGER,
    'rækkens egen status vinder over kortets')
  assert.equal(atletFund({ status: 'shared', findings: fund }).findings.length, 1)
  for (const file of ['beskederOgVaegt.jsx', 'athleteAnalysisBefore.jsx', 'contactBaseFactory.jsx'])
    assert.match(kilde(`./${file}`), /<VideoFeedbackPlayback [^>]*status=\{analysis\.status\}/, file)
  assert.match(kilde('./VideoFeedbackPlayback.jsx'), /mountAtletVideoTracker\(root\.current, \{ analysisId, status \}\)/)
  assert.match(kilde('./AtletVideoTracker.jsx'), /atletFund\(state\.row, status\)/)
})

test('ét ordfilter: claude, ai, udkast, kladde og forslag i alle bøjninger, men ikke i almindelige ord', () => {
  for (const ord of ['Claude', 'claude-forslag', 'AI', 'AI-udkast', 'udkastet', 'kladden', 'forslaget', 'Forslag'])
    assert.equal(udkastOrd(`x ${ord} y`), true, ord)
  for (const ord of ['Brystet op', 'maile', 'aim', 'Daisy', 'fartfald 24%', 'samlet'])
    assert.equal(udkastOrd(ord), false, ord)
})

test('skriftligt svar, tale og kort video: delt tekst renses før visning; id og varighed bevares', () => {
  const ren = rensDeltTekst(blandet)
  assert.deepEqual(ren.reply, [{ text: 'Flot sæt, brystet op' }])
  assert.deepEqual(ren.works, [{ text: 'Stangen holder linjen' }])
  assert.deepEqual(ren.focus, [])
  assert.deepEqual(ren.next_set, [{ text: 'Tre reps på 180 kg' }])
  assert.deepEqual(ren.talesvar, { id: 'tale-1', duration_ms: 60000 }, 'talesvaret kan stadig afspilles, fokus uden udkastord')
  assert.deepEqual(ren.coachvideo, blandet.coachvideo)
  assert.doesNotMatch(JSON.stringify(ren), FORBUDT)
  assert.equal(deltFokus('Kladde: brystet op'), null)
  assert.equal(deltFokus('Brystet op'), 'Brystet op')
  // Overlays for tale og kort video viser fokus fra video_talesvar/video_coachsvar kun gennem samme filter.
  for (const file of ['../videoTalesvarOverlay.mjs', '../videoCoachvideoOverlay.mjs'])
    assert.match(kilde(file), /if \(deltFokus\(row\.focus\)\) rod\.append/, file)
})

test('samtalen: atleten ser delt tekst gennem filtret, kvitteringen er uændret, kladden står ikke som svar', () => {
  const delt = { id: 'v1', athlete_id: 'atlet-1', status: 'shared', athlete_feedback: blandet, analyzed_at: '2026-12-06T10:00:00Z' }
  const tekst = feedbackText(delt, 'athlete')
  assert.doesNotMatch(tekst, FORBUDT)
  assert.match(tekst, /Flot sæt, brystet op/)
  assert.match(tekst, /Coachen har talt og tegnet over din video\./)
  assert.match(tekst, /Fokus: Brystet op ud af hullet/)
  assert.match(feedbackText(delt, 'coach'), /Claude-forslag/, 'coachen ser sin egen tekst uændret')
  const kladde = { id: 'v2', athlete_id: 'atlet-1', status: 'draft', source_mode: 'athlete_submission', created_at: '2026-12-06T10:00:00Z',
    athlete_feedback: { works: [{ text: 'Claude-forslag' }] } }
  assert.match(feedbackText(kladde, 'athlete'), /afventer feedback/)
  assert.doesNotMatch(feedbackText(kladde, 'athlete'), FORBUDT)
  assert.equal(threadFor('atlet-1', [], [{ ...kladde, source_mode: 'coach_web', status: 'coach_approved' }]).length, 0)
})

test('indlæsning og cache: rækker fra den delte RPC renses ét sted og bærer status fra kilden', async () => {
  const database = { rpc: async () => ({ data: [{ id: 'v1', athlete_feedback: blandet }], error: null }) }
  const { data } = await readSharedInboxVideos(database)
  assert.equal(data[0].status, 'shared')
  assert.doesNotMatch(JSON.stringify(data[0].athlete_feedback), FORBUDT)
  assert.deepEqual(rensDeltVideo({ id: 'v2', athlete_feedback: null }), { id: 'v2', status: 'shared', athlete_feedback: null })
  assert.match(kilde('./laesninger.js'), /data\.filter\(item => item && item\.id\)\.map\(rensDeltVideo\)/)
  assert.match(kilde('../entropi2/conversation/conversationAdapters.mjs'), /rows\.set\(row\.id, \{ \.\.\.rensDeltVideo\(row\), athlete_id: s\.athleteId, status: 'shared' \}\)/)
  // Den eneste lokale cache på atletens side er listen af egne client_analysis_id'er; ingen feedbacktekst gemmes.
  const adapter = kilde('../entropi2/conversation/conversationAdapters.mjs')
  assert.doesNotMatch(adapter.match(/setItem\([^)]*\)/g)?.join(' ') || '', /feedback|findings/)
})
