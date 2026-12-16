// Ordre 4317: atletkortets videolinje står over ⋯-folden i atletens række, med samme ord som Kræver dig, og gentages ikke
// inde i kortet. Kun opdigtede navne og rækker. Rød før (ordet stod tre steder, og kortet gentog linjen), grøn efter.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import CoachAthleteWorkspace from './CoachAthleteWorkspace.mjs'
import { VIDEO_VENTER, videoVenterLinje } from './videoVenter4303.mjs'

const athlete = { id: 'a-4317', name: 'Opdigtet Atlet' }
const inbox = [{ key: 'video-v1', athlete, item: { kind: 'video', key: 'video-v1', video: { id: 'v1' }, createdAt: '2026-12-14T17:30:00.000Z' } }]
const data = { facts: { athlete, today: '2026-12-16' }, compact: { signals: [], video: videoVenterLinje(inbox, athlete.id) }, signals: [] }

test('4317: ordet står ét sted, og Kræver dig henter det derfra', () => {
  assert.equal(VIDEO_VENTER, 'Video venter på feedback')
  assert.equal(videoVenterLinje(inbox, athlete.id).text, 'Video venter på feedback · 14. dec')
  for (const fil of ['coachModel.mjs', 'coachAttention.mjs']) {
    const kilde = readFileSync(new URL(`./${fil}`, import.meta.url), 'utf8')
    assert.match(kilde, /import \{ VIDEO_VENTER \} from '\.\/videoVenter4303\.mjs'/, fil)
    assert.doesNotMatch(kilde, /'Video venter på feedback'/, fil)
  }
})

test('4317: med linjen over folden gentager atletkortet den ikke; uden flaget står den som før', () => {
  const over = renderToStaticMarkup(h(CoachAthleteWorkspace, { data, athlete, utenNavn: true, videoOverFold: true, onOpenVideo: () => {} }))
  assert.doesNotMatch(over, /Video venter/)
  const som = renderToStaticMarkup(h(CoachAthleteWorkspace, { data, athlete, utenNavn: true, onOpenVideo: () => {} }))
  assert.match(som, /Video venter på feedback · 14\. dec/)
})
