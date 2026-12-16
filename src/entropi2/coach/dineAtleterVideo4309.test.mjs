// Ordre 4309: atletens række i Dine atleter viser mærket "Video venter" uden ⋯, og trykket åbner samme række som Kræver dig.
// Uden ubesvaret video står intet. Kun opdigtede navne og rækker. Rød før (mærket fandtes ikke), grøn efter.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import AthleteOverview from './AthleteOverview.mjs'
import { videoVenterLinje } from './videoVenter4303.mjs'

const atlet = (id, name) => ({ id, name, status: 'active' })
const athletes = [atlet('a', 'Anna Prøve'), atlet('b', 'Bo Prøve')]
const inbox = [{ key: 'video-v1', athlete: athletes[0], item: { kind: 'video', key: 'video-v1', video: { id: 'v1' }, createdAt: '2026-12-14T17:30:00.000Z' } }]
const context = { day: '2026-12-16', athletes, plans: {}, calendarReady: false, logs: null, actions: [] }
const video = athlete => videoVenterLinje(inbox, athlete.id)

test('4309: mærket står i rækken uden for ⋯, kun for atleten med ubesvaret video', () => {
  const html = renderToStaticMarkup(h(AthleteOverview, { context, openProfile: () => {}, video, onOpenVideo: () => {} }))
  assert.equal((html.match(/data-coach-dine-atleter-video="/g) || []).length, 1)
  // Ordre 4317: mærket bruger samme ord som Kræver dig.
  assert.match(html, /<button[^>]*data-coach-dine-atleter-video="a"[^>]*>Video venter på feedback · 14\. dec<\/button>/)
  assert.match(html, /aria-label="Video venter på feedback · 14\. dec fra Anna Prøve, åbn videoen"/)
  // Ikke inde i ⋯-folden.
  const flere = html.indexOf('data-u11-flere="a"')
  assert.ok(flere === -1 || html.indexOf('data-coach-dine-atleter-video="a"') < flere)
  const uden = renderToStaticMarkup(h(AthleteOverview, { context, openProfile: () => {} }))
  assert.doesNotMatch(uden, /Video venter/)
})

test('4309: trykket åbner samme række som Kræver dig', () => {
  let aabnet = null
  const el = AthleteOverview({ context, openProfile: () => {}, video, onOpenVideo: row => { aabnet = row } })
  const find = node => !node || typeof node !== 'object' ? null : node.props?.['data-coach-dine-atleter-video'] ? node
    : [].concat(node.props?.children ?? []).flat(Infinity).map(find).find(Boolean) ?? null
  find(el).props.onClick()
  assert.equal(aabnet, inbox[0])
})
