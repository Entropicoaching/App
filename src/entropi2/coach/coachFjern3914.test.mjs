// Ordre 3914 (Marc 12. dec.: "lige nu kan jeg fx ikke FJERNE notifikationer"): fjern én, fjern alle,
// og noget nyt af samme slags vises igen. Syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'
import { coachHomeModel } from './coachModel.mjs'
import { medFjernet, udenFjernede, indlaesFjernet, gemFjernet, markerBeskederLaest, beskedRaekker } from './coachFjern.mjs'

const video = (id, created) => ({ id, athlete_id: athleteId, status: 'draft', source_mode: 'athlete_submission', created_at: created })
const props = videos => {
  const p = productionFixture()
  p.coachMorningData.videos.rows = videos
  return { ...p, tab: 'inbox', onFjern: () => {} }
}
const hukommelse = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

test('fjern én: rækken forsvinder, den anden står, og der er en Fjern-knap med aria-label', () => {
  const p = props([video('v1', `${day}T08:00:00Z`), video('v2', `${day}T09:00:00Z`)])
  const html = render(h(CoachView, p))
  assert.match(html, /data-coach-fjern="video-v1"/)
  assert.match(html, /aria-label="Fjern Video venter på feedback[^"]* fra Syntetisk atlet"/)
  assert.match(html, /data-coach-fjern-alle/)
  const rows = coachHomeModel(p, new Date(`${day}T12:00:00Z`)).inbox
  const fjernet = medFjernet({}, rows.filter(r => r.key === 'video-v1'))
  const efter = render(h(CoachView, { ...p, fjernet }))
  assert.doesNotMatch(efter, /data-coach-action="video-v1"/)
  assert.match(efter, /data-coach-action="video-v2"/)
})

test('fjern alle: intet venter, og fjernelsen overlever genindlæsning pr. coach', () => {
  const p = props([video('v1', `${day}T08:00:00Z`), video('v2', `${day}T09:00:00Z`)])
  const rows = coachHomeModel(p, new Date(`${day}T12:00:00Z`)).inbox
  const lager = hukommelse()
  assert.equal(gemFjernet('coach-a', medFjernet({}, rows), lager), true)
  const fjernet = indlaesFjernet('coach-a', lager)
  assert.equal(udenFjernede(rows, fjernet).length, 0)
  assert.deepEqual(indlaesFjernet('coach-b', lager), {})
  const html = render(h(CoachView, { ...p, fjernet }))
  assert.doesNotMatch(html, /data-coach-action="video-/)
  assert.doesNotMatch(html, /data-coach-fjern-alle/)
  assert.deepEqual(indlaesFjernet('coach-a', { getItem: () => { throw new Error('spærret') } }), {})
})

test('noget nyt efter fjern vises: ny video og nyt antal i samme spor', () => {
  const p = props([video('v1', `${day}T08:00:00Z`)])
  const fjernet = medFjernet({}, coachHomeModel(p, new Date(`${day}T12:00:00Z`)).inbox)
  const ny = render(h(CoachView, { ...props([video('v1', `${day}T08:00:00Z`), video('v3', `${day}T10:00:00Z`)]), fjernet }))
  assert.doesNotMatch(ny, /data-coach-action="video-v1"/)
  assert.match(ny, /data-coach-action="video-v3"/)
  const besked = { key: 'message-a-besked', athlete: { id: 'a' }, item: { kind: 'message', createdAt: '2026-12-12T08:00:00Z', count: 1 }, reason: '1 ulæst besked' }
  const efterBesked = medFjernet({}, [besked])
  assert.equal(udenFjernede([besked], efterBesked).length, 0)
  const flere = { ...besked, item: { ...besked.item, count: 2 }, reason: '2 ulæste beskeder' }
  assert.equal(udenFjernede([flere], efterBesked).length, 1)
  assert.equal(beskedRaekker([besked, { key: 'video-x', item: { kind: 'video' } }]).length, 1)
})

test('beskeder markeres læst i read_by_coach for netop atleten og sporet', async () => {
  const kald = []
  const kaede = { eq: (...a) => { kald.push(['eq', ...a]); return kaede }, or: f => { kald.push(['or', f]); return kaede }, then: r => r({ error: null }) }
  const client = { from: t => { kald.push(['from', t]); return { update: v => { kald.push(['update', v]); return kaede } } } }
  assert.equal(await markerBeskederLaest(client, 'a', 'teknik'), true)
  assert.deepEqual(kald.slice(0, 2), [['from', 'messages'], ['update', { read_by_coach: true }]])
  assert.ok(kald.some(k => k[0] === 'eq' && k[1] === 'athlete_id' && k[2] === 'a'))
  assert.ok(kald.some(k => k[0] === 'eq' && k[1] === 'category' && k[2] === 'teknik'))
  assert.equal(await markerBeskederLaest(null, 'a', 'besked'), false)
})
