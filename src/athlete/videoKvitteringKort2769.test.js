import test from 'node:test'
import assert from 'node:assert/strict'
import { contactModules, nodes, text } from './contactHarness.mjs'
import { install } from './athleteAnalysisConclusionLoader.mjs'
import { videoKvitteringTekst } from './videoFeedbackFollowUp.mjs'
install()
const { lavBeskederOgVaegt } = await contactModules()
const { setBackend } = await import('./contactFakes.mjs')

// Ordre 2769: Beskeder-kortet viser "Forstået, jeg prøver det" én gang og "Sendt" efter kvittering. Syntetiske data.
const row = { id: 'review-2769', athlete_id: 'demo-2769', lift: 'squat', status: 'shared', analyzed_at: '2026-10-20T12:00:00Z',
  athlete_seen_at: '2026-10-21', athlete_feedback: { talesvar: { id: 't', focus: 'Knæ ud', duration_ms: 4000 } } }
const base = { athlete: { id: 'demo-2769' }, openSharedVideoId: row.id, sharedVideoAnalyses: [row],
  setMessages: () => {}, setUnreadMsgCount: () => {}, onReadError: () => () => {} }
const knapper = tree => nodes(tree).filter(n => n.props?.['data-video-kvittering'])
const render = () => { globalThis.window = { location: { search: '' } }; return lavBeskederOgVaegt(base).renderSharedFeedbackCards() }

test('kortet viser én kvitteringsknap, og efter afsendt kvittering står der Sendt, ikke en ny knap', async () => {
  const foer = knapper(render())
  assert.equal(foer.length, 1)
  assert.equal(foer[0].props['data-video-kvittering'], 'klar')
  assert.equal(text(foer[0]), 'Forstået, jeg prøver det')
  const content = videoKvitteringTekst(row, 'Squat')
  assert.equal(content, 'Forstået, jeg prøver det. Squat: Knæ ud\nVideo-id: review-2769')
  setBackend(null, async () => ({ ok: true, data: [{ id: 'm1', athlete_id: 'demo-2769', sender_role: 'athlete', category: 'teknik', content }] }))
  await lavBeskederOgVaegt(base).fetchAthleteMessages('demo-2769')
  const efter = knapper(render())
  assert.equal(efter.length, 1)
  assert.equal(efter[0].props['data-video-kvittering'], 'sendt')
  assert.equal(efter[0].props.disabled, true)
  assert.match(text(efter[0]), /^Sendt/)
  assert.equal(nodes(render()).filter(n => text(n) === 'Forstået, jeg prøver det' && n.type === 'button').length, 0)
  setBackend(null, null)
})
