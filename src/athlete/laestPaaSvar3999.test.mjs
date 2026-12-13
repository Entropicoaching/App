import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { contactModules, nodes, text } from './contactHarness.mjs'
import { LAEST_AF_COACH, LAEST_AF_ATLETEN, laestAfCoachLabel, checkinSetTekst, kostSetTekst } from '../entropi2/coach/laestStatus.mjs'

// Ordre 3999: atleten ser "Læst af coach" under sin egen seneste besked, når coachen har åbnet den. Syntetiske data.
const { Contact, lavBeskederOgVaegt } = await contactModules()
const fail = () => { throw Error('Unexpected action') }
const own = (id, at, extra = {}) => ({ id, sender_role: 'athlete', category: 'besked', content: `Syntetisk ${id}`, created_at: at, read_by_coach: false, ...extra })
const coach = { id: 'c1', sender_role: 'coach', category: 'besked', content: 'Syntetisk svar', created_at: '2026-12-13T09:00:00Z', read_at: null }
function render(messages, msgTrack = 'besked') {
  const p = { contactLatest: true, messages, sharedVideoAnalyses: [], sharedVideoLoading: false, sharedVideoError: null,
    msgTrack, messageInput: '', messagesEndRef: { current: null }, fetchSharedVideoAnalyses: fail,
    formatMsgTime: x => x, sendAthleteMessage: fail, setMessageInput: fail, setMsgTrack: fail }
  const factory = lavBeskederOgVaegt({ ...p, athlete: { id: 'synthetic' }, openSharedVideoId: null, setOpenSharedVideoId: fail, setTab: fail })
  return Contact({ ...p, renderSharedFeedbackCards: factory.renderSharedFeedbackCards })
}
const marks = tree => nodes(tree).filter(n => n.props && 'data-laest-af-coach' in n.props)

test('ens ord: Læst af coach og Læst af atleten, Set kun om kostugen', () => {
  assert.equal(LAEST_AF_COACH, 'Læst af coach'); assert.equal(LAEST_AF_ATLETEN, 'Læst af atleten')
  assert.equal(laestAfCoachLabel(true), 'Læst af coach')
  for (const v of [false, null, undefined, 'true', 1]) assert.equal(laestAfCoachLabel(v), null)
  assert.match(checkinSetTekst({ checkin: { readAt: '2026-12-13T19:05:00Z' } }), /^Check-in-svar: Læst af atleten /)
  assert.equal(checkinSetTekst({ checkin: { readAt: null } }), 'Check-in-svar: Ikke læst endnu')
  assert.doesNotMatch(String(kostSetTekst({ kost: { seen: 'ikke' } })), /af coach|af atleten/)
})

test('Læst af coach vises kun under atletens seneste egen besked, når read_by_coach er sat', () => {
  const [a, b] = [own('a', '2026-12-13T08:00:00Z', { read_by_coach: true }), own('b', '2026-12-13T10:00:00Z', { read_by_coach: true })]
  const m = marks(render([a, coach, b]))
  assert.equal(m.length, 1); assert.equal(text(m[0]).trim(), 'Læst af coach')
  assert.equal(marks(render([a, own('b', '2026-12-13T10:00:00Z')])).length, 0, 'seneste ikke åbnet: ingen markering')
  assert.equal(marks(render([own('b', '2026-12-13T10:00:00Z', { read_by_coach: undefined })])).length, 0, 'ingen data: intet')
  assert.equal(marks(render([coach])).length, 0, 'coachens egne beskeder får den ikke')
})

test('markeringen følger sporet', () => {
  const t = own('t', '2026-12-13T10:00:00Z', { category: 'teknik', read_by_coach: true })
  assert.equal(marks(render([t], 'besked')).length, 0)
  assert.equal(marks(render([t], 'teknik')).length, 1)
})

test('kilden bruger samme ord som laestStatus', () => {
  const src = readFileSync(new URL('./BeskederTab.jsx', import.meta.url), 'utf8')
  assert.match(src, new RegExp(`>${LAEST_AF_COACH}<`))
  assert.match(src, /read_by_coach === true/)
})
