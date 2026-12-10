// Ordre 3843: Enkel viser pausen under planlinjen, med samme tekst som passets oversigt (3837).
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier))
    return { url: new URL('../../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { pauseLinje } = await import('./enkelPas.mjs')
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { default: EnkelUge } = await import('./EnkelUge.mjs')
const { parsePlannedRpe } = await import('../../athlete/ugeHjaelp.js')

test('uden programpause står standardpausen: 120 s til hovedløft, 90 s til resten', () => {
  assert.equal(pauseLinje({ name: 'Squat' }), 'Pause: 2 min. (standard)')
  assert.equal(pauseLinje({ name: 'Face pull' }), 'Pause: 1 min. 30 sek. (standard)')
})

test('programmets pause står uden "standard", og ulæselig pause siger det', () => {
  assert.equal(pauseLinje({ name: 'Squat', restSeconds: '3 min' }), 'Pause: 3 min.')
  assert.equal(pauseLinje({ name: 'Squat', restSeconds: 'lidt' }), 'Planlagt pause kan ikke læses')
})

test('Enkel-ugen viser pausen under hver øvelse', () => {
  const week = { sessions: [{ id: 1, exercises: [{ id: 1, name: 'Squat', sets: 3, reps: '5' }, { id: 2, name: 'Face pull', sets: 3, reps: '12', restSeconds: '60 sek' }] }] }
  const html = renderToStaticMarkup(createElement(EnkelUge, { week, exerciseLogs: [], parsePlannedRpe, readOnly: true, getNow: () => new Date('2026-12-10T10:00:00') }))
  assert.equal((html.match(/data-enkel-pause/g) || []).length, 2)
  assert.match(html, /Pause: 2 min\. \(standard\)/)
  assert.match(html, /Pause: 1 min\./)
})
