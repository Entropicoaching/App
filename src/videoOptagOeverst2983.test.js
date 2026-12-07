import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const html = readFileSync(fileURLToPath(new URL('../public/videocoach.html', import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

test('2983: guiden skriver ikke markeringen ved visning, kun efter analyse eller send', () => {
  assert.match(html, /mountUploadFilmGuide\(document, \(\) => \(\{\n\s+getItem: key => window\.localStorage\.getItem\(key\),\n\s+setItem: \(\) => \{\},/)
  assert.match(html, /window\.vcMarkFilmGuideSeen = \(\) => \{ try \{ window\.localStorage\.setItem\(FILM_GUIDE_KEY, '1'\)/)
  const start = html.indexOf("setAthleteState = (state, detail = '') => {")
  assert.ok(start > 0)
  assert.ok(html.slice(start, start + 200).includes("state === 'done' || state === 'sent'"))
  assert.ok(html.slice(start, start + 200).includes('window.vcMarkFilmGuideSeen?.()'))
})

test('2983: sendeteksten bliver staaende paa startskaermen', () => {
  assert.ok(html.includes('Videoen sendes først, når du selv trykker Send video til coach.'))
})
