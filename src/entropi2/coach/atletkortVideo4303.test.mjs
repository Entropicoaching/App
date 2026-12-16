import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteCard from './atletkort/AthleteCard.mjs'
import { videoVenterLinje } from './videoVenter4303.mjs'

// Ordre 4303: atletkortet viser seneste ubesvarede video som én linje med dato; ét tryk åbner svarvejen.
// Kun opdigtede rækker. Rød før (linjen fandtes ikke), grøn efter.
const athlete = { id: 'a-4303', name: 'Opdigtet Atlet' }
const videoRow = (id, createdAt, athleteId = athlete.id) => ({ key: `video-${id}`, athlete: { ...athlete, id: athleteId },
  item: { kind: 'video', key: `video-${id}`, video: { id }, createdAt } })
const inbox = [videoRow('v1', '2026-12-11T10:00:00.000Z'), videoRow('v2', '2026-12-14T17:30:00.000Z'),
  { key: 'message-a-4303-besked', athlete, item: { kind: 'message', count: 1, createdAt: '2026-12-15T10:00:00.000Z' } },
  videoRow('v9', '2026-12-15T23:30:00.000Z', 'anden')]

test('4303: seneste ubesvarede video for atleten, med dansk dato', () => {
  const linje = videoVenterLinje(inbox, athlete.id)
  assert.equal(linje.text, 'Video venter på feedback · 14. dec')
  assert.equal(linje.row.item.video.id, 'v2')
  // Dansk dato: 23:30 UTC den 15. er den 16. i København.
  assert.equal(videoVenterLinje(inbox, 'anden').text, 'Video venter på feedback · 16. dec')
})

test('4303: uden ubesvaret video vises intet', () => {
  assert.equal(videoVenterLinje([inbox[2]], athlete.id), null)
  assert.equal(videoVenterLinje(undefined, athlete.id), null)
  const html = renderToStaticMarkup(h(AthleteCard, { enabled: true, utenNavn: true, facts: { athlete, today: '2026-12-16' },
    compact: { signals: [], video: null } }))
  assert.doesNotMatch(html, /Video venter/)
})

test('4303: atletkortet viser linjen som én knap, og trykket åbner rækken', () => {
  const linje = videoVenterLinje(inbox, athlete.id)
  const html = renderToStaticMarkup(h(AthleteCard, { enabled: true, utenNavn: true, facts: { athlete, today: '2026-12-16' },
    compact: { signals: [], video: linje }, onOpenVideo: () => {} }))
  assert.match(html, /<button[^>]*data-coach-atletkort-video="a-4303"[^>]*>Video venter på feedback · 14\. dec<\/button>/)
  assert.doesNotMatch(html, /disabled/)
  let aabnet = null
  const el = AthleteCard({ enabled: true, utenNavn: true, facts: { athlete, today: '2026-12-16' }, compact: { signals: [], video: linje }, onOpenVideo: row => { aabnet = row } })
  const knap = el.props.children.find(child => child && child.props?.['data-coach-atletkort-video'])
  knap.props.onClick()
  assert.equal(aabnet.item.video.id, 'v2')
})
