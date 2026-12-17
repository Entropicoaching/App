// Ordre 4342: atletens svar på feedback i Indbakke fører til passet i Log. Syntetiske id'er og tekster.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { erFeedbackSvar, saetPasMaal, tagPasMaal } from './svarTilPas4342.mjs'
import { feedbackSvarForspand, feedbackSvarIndhold } from '../home/feedbackSvar4335.mjs'
import { IndbakkeSvar } from './indbakkeSvar4254.mjs'

const ATLET = 'atlet-syntetisk-4342'
const SVAR = feedbackSvarIndhold({ dato: '2026-12-17', titel: 'Dag 1 — Squat', tekst: 'Tak, jeg holder kg.' })
const raekke = detail => ({ key: 'k', athlete: { id: ATLET, name: 'Testatlet' }, item: { kind: 'message', track: 'besked', detail } })

test('kun en besked, der er svar på feedback, er en svar-række', () => {
  assert.equal(erFeedbackSvar(raekke(SVAR)), true)
  assert.equal(erFeedbackSvar(raekke('Hej coach')), false)
  assert.equal(erFeedbackSvar({ ...raekke(SVAR), item: { kind: 'video', detail: SVAR } }), false)
  assert.equal(erFeedbackSvar({ item: { kind: 'message', detail: SVAR } }), false)
})

test('målet rammer kun passet med samme dato og titel hos samme atlet og bruges én gang', () => {
  assert.equal(saetPasMaal(ATLET, SVAR), true)
  assert.equal(tagPasMaal('anden-atlet', feedbackSvarForspand('2026-12-17', 'Dag 1 — Squat')), false)
  assert.equal(tagPasMaal(ATLET, feedbackSvarForspand('2026-12-16', 'Dag 1 — Squat')), false)
  assert.equal(tagPasMaal(ATLET, feedbackSvarForspand('2026-12-17', 'Dag 1')), false)
  assert.equal(tagPasMaal(ATLET, feedbackSvarForspand('2026-12-17', 'Dag 1 — Squat')), true)
  assert.equal(tagPasMaal(ATLET, feedbackSvarForspand('2026-12-17', 'Dag 1 — Squat')), false)
  assert.equal(saetPasMaal(ATLET, 'Hej coach'), false)
  assert.equal(tagPasMaal(ATLET, ''), false)
})

test('den åbnede række har "Se ved passet", når der er en vej dertil', () => {
  const med = renderToStaticMarkup(h(IndbakkeSvar, { row: raekke(SVAR), client: null, onTilPas: () => {} }))
  assert.match(med, /data-coach-svar-til-pas="k"[^>]*>Se ved passet</)
  const uden = renderToStaticMarkup(h(IndbakkeSvar, { row: raekke(SVAR), client: null }))
  assert.doesNotMatch(uden, /Se ved passet/)
})
