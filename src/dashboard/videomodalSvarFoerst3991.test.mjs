import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderVideoReviewLayout } from './videoReviewLayout.mjs'
import { registrerKoe, noterAabnet, efterVideoSvar, harNaesteVideo, nulstilGemOgNaeste } from '../entropi2/coach/gemOgNaeste.mjs'

// Ordre 3991: kun syntetiske data.
const Fragment = Symbol('Fragment')
const h = (tag, props, ...children) => ({ tag, props: props || {}, children: children.flat(Infinity).filter(x => x != null && x !== false) })
const atlet = id => ({ id, name: `Atlet ${id}` })
const video = (id, createdAt) => ({ key: `video-v${id}`, kind: 'video', athlete: atlet(id), createdAt, count: 1, video: { id: `v${id}` } })
const kilde = readFileSync(new URL('./VideoReviewModal.jsx', import.meta.url), 'utf8')

test('standardlayout: svar og handling foerst, analyse bag Vis analyse', () => {
  const parts = Object.fromEntries(['measurement', 'packageReview', 'athleteNote', 'evidence', 'feedback', 'actions'].map(id => [id, h('section', { id }, id)]))
  const tree = renderVideoReviewLayout(h, Fragment, parts, false)
  assert.deepEqual(tree.children.slice(0, 3), [parts.athleteNote, parts.feedback, parts.actions])
  const fold = tree.children[3]
  assert.equal(fold.tag, 'details')
  assert.equal(fold.props.open, undefined)
  assert.equal(fold.children[0].children[0], 'Vis analyse')
  assert.deepEqual(fold.children.slice(1), [parts.measurement, parts.packageReview, parts.evidence])
})

test('svarfeltet og Send-raekken staar foer felter, baseline og kvalitet i modalen', () => {
  const pos = text => { const i = kilde.indexOf(text); assert.ok(i > 0, text); return i }
  assert.ok(pos('Svar til atleten</span>') < pos('{svarRaekke}'))
  assert.ok(pos('{svarRaekke}') < pos('feedbackEditorFields.map'))
  assert.ok(pos('{svarRaekke}') < pos('Personlig baseline · valgfri'))
  assert.match(kilde, /Gem og næste<\/button>/)
  // 4151: naesteFindes = saveNextAvailable || harNaeste, eller kun harNaeste fra traaden efter en beskedraekke.
  assert.match(kilde, /disabled=\{sendBlocked \|\| !naesteFindes\}/, 'slaaet fra uden naeste klip')
})

test('harNaesteVideo: sand kun med et andet ventende klip, og aendrer intet', () => {
  nulstilGemOgNaeste()
  const aabnet = []
  const items = [video('a', '1'), video('b', '2')]
  registrerKoe({ items, coachId: 'k', openItem: item => aabnet.push(item.key) })
  assert.equal(harNaesteVideo('a'), false, 'intet aabnet endnu')
  noterAabnet(items[0])
  assert.equal(harNaesteVideo('a'), true)
  assert.equal(harNaesteVideo('a'), true, 'gentagne kald forbruger intet')
  assert.deepEqual(aabnet, [])
  registrerKoe({ items: [items[0]], coachId: 'k', openItem: item => aabnet.push(item.key) })
  assert.equal(harNaesteVideo('a'), false, 'ingen naeste klip')
  assert.equal(efterVideoSvar('a'), 'ingen')
  nulstilGemOgNaeste()
})
