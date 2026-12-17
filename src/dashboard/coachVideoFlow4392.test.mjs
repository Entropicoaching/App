import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as layout from './videoReviewLayout.mjs'
import * as gem from '../entropi2/coach/gemOgNaeste.mjs'
import { openCoachRow } from '../entropi2/coach/coachModel.mjs'

// Ordre 4392 (Marc 17. dec.: "se video, derefter se kommentarer+analyse, og så til sidst selv give feedback"). Kun syntetiske data.
const Fragment = Symbol('Fragment')
const h = (tag, props, ...children) => ({ tag, props: props || {}, children: children.flat(Infinity).filter(x => x != null && x !== false) })
const kilde = navn => readFileSync(new URL(navn, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const modal = kilde('./VideoReviewModal.jsx')

test('coachVideoFlow4392: rækkefølgen er video, kommentar og analyse, coachens feedback', () => {
  assert.equal(typeof layout.renderVideoFlow, 'function', 'renderVideoFlow findes')
  const parts = Object.fromEntries(['hoved', 'video', 'athleteNote', 'meta', 'markers', 'measurement', 'mere', 'conclusion', 'feedback', 'actions']
    .map(id => [id, h('div', { id }, id)]))
  const tree = layout.renderVideoFlow(h, Fragment, parts)
  assert.equal(tree.tag, Fragment)
  const [hoved, video, analyse, feedback] = tree.children
  assert.equal(tree.children.length, 4)
  assert.equal(hoved, parts.hoved, 'kun hovedet over videoen')
  assert.equal(video.props['aria-label'], 'Video')
  assert.deepEqual(video.children, [parts.video])
  assert.equal(analyse.props['aria-label'], 'Kommentar og analyse')
  assert.deepEqual(analyse.children, [parts.athleteNote, parts.meta, parts.markers, parts.measurement, parts.mere])
  assert.equal(feedback.props['aria-label'], 'Din feedback')
  assert.deepEqual(feedback.children, [parts.conclusion, parts.feedback, parts.actions])
})

test('coachVideoFlow4392: modalen tegner kun de tre trin, videoen hentes og står øverst', () => {
  const krop = modal.slice(modal.indexOf('data-video-flow-indhold=""'))
  assert.match(krop, /^data-video-flow-indhold=""[^\n]*\n\s*\{renderVideoFlow\(createElement, Fragment, \{\n\s*hoved,\n\s*video: <AtletensVideo /, 'intet andet før hovedet og videoen')
  assert.equal(modal.includes('>Gennemgå måling<'), false, 'ingen ekstra titel over videoen')
  assert.equal(modal.includes('Originalvideoen lagres ikke'), false, 'ingen forældet tekst om videoen')
  assert.match(modal, /<video ref=\{hent\} controls playsInline preload="metadata"/)
  assert.match(modal, /el\.src = url/, 'videoens adresse sættes, når den er hentet')
  // Hovedet: navn, løft og dato og Luk, intet andet (kg, reps og variation står under videoen).
  const hoved = modal.slice(modal.indexOf('const hoved = ('), modal.indexOf('const meta = ('))
  assert.match(hoved, /\{navn\} · \{VIDEOCOACH_LIFTS\[analysis\.lift\] \|\| analysis\.lift\}/)
  assert.doesNotMatch(hoved, /load_kg|reps_count|variation|rpe/)
  const handlinger = kilde('./videoReviewHandlinger.js')
  assert.match(handlinger, /status,analyzed_at,created_at,video_path,low_conf_pct/, 'gennemgangen henter videoens sti')
})

test('coachVideoFlow4392: Send fører tilbage, Gem og næste går videre', () => {
  assert.match(modal, /naeste \? m\.efterVideoSvar\(analysis\.athlete_id\) : m\.tilbageEfterVideoSvar\?\.\(analysis\.athlete_id\)/)
  assert.match(modal, /onClick=\{\(\) => sendToAthlete\(true\)\}[^\n]*>Gem og næste</)
  assert.match(modal, /onClick=\{\(\) => sendToAthlete\(false\)\}[^\n]*Send til atleten/)
})

test('coachVideoFlow4392: tilbage hvor coachen kom fra (forside, Dine atleter, Indbakke)', () => {
  gem.nulstilGemOgNaeste()
  const atlet = { id: 'a1', name: 'Atlet A' }
  const row = { item: { kind: 'video', key: 'video-v1', athlete: atlet, video: { id: 'v1' } }, athlete: atlet }
  for (const [fra, forventet] of [['list', 'list'], ['inbox', 'inbox']]) {
    const kald = []
    const callbacks = { openCoachPriorityItem: (item, scope) => kald.push(['aabn', item.key, scope]), setView: v => kald.push(['view', v]), setSelectedAthlete: a => kald.push(['atlet', a]) }
    openCoachRow(row, callbacks, fra)
    assert.deepEqual(kald, [['aabn', 'video-v1', 'inbox']], 'videoen åbnes som før (indbakke-scope)')
    assert.equal(gem.tilbageEfterVideoSvar('anden'), null, 'en anden atlets svar flytter intet')
    assert.equal(gem.tilbageEfterVideoSvar('a1'), forventet)
    assert.deepEqual(kald.slice(1), [['atlet', null], ['view', forventet]])
    assert.equal(gem.tilbageEfterVideoSvar('a1'), null, 'bruges én gang')
  }
  // En beskedrække husker intet sted for video.
  const besked = { item: { kind: 'message', key: 'msg-a1', athlete: atlet }, athlete: atlet }
  openCoachRow(besked, { openCoachPriorityItem: () => {}, setView: () => assert.fail('ingen visning') }, 'list')
  assert.equal(gem.tilbageEfterVideoSvar('a1'), null)
  gem.nulstilGemOgNaeste()
})

test('coachVideoFlow4392: en video i Indbakke åbner videovisningen, ikke et svarfelt i listen', () => {
  const skaerm = readFileSync(new URL('../entropi2/coach/CoachScreen.mjs', import.meta.url), 'utf8')
  assert.match(skaerm, /const svarbar = \(row, kompakt\) => [^\n]*kanSvares\(row\) && row\.item\?\.kind !== 'video'/)
})
