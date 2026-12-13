import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { FILM_GUIDE_KEY, FILM_GUIDE_FOLDED_LABEL, mountFilmGuide } from '../public/videoFilmGuide.mjs'

const html = readFileSync(fileURLToPath(new URL('../public/videocoach.html', import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

function fakes() {
  const mk = () => ({ hidden: false, attributes: {}, listeners: {}, setAttribute(k, v) { this.attributes[k] = v }, addEventListener(k, f) { this.listeners[k] = f }, removeEventListener() {} })
  return { b: mk(), p: mk(), a: mk() }
}
const store = value => ({ getItem: () => value, setItem() {} })

test('4017: guiden er foldet ved foerste besoeg i instant-tilstand og aabnes med ét tryk', () => {
  const { b, p, a } = fakes()
  mountFilmGuide(b, p, a, () => store(null), { foldedByDefault: true })
  assert.equal(p.hidden, true)
  assert.equal(b.attributes['aria-expanded'], 'false')
  b.listeners.click({ stopPropagation() {} })
  assert.equal(p.hidden, false)
})

test('4017: uden foldedByDefault er opfoerslen uaendret (aaben foerste gang)', () => {
  const { b, p, a } = fakes()
  mountFilmGuide(b, p, a, () => store(null))
  assert.equal(p.hidden, false)
  assert.equal(FILM_GUIDE_KEY, 'videocoach:filmguide:seen:v1')
})

test('4017: knappen Optag eller vælg video kommer foer guiden i instant-DOM', () => {
  const start = html.indexOf("if (VC_ATHLETE_INSTANT) {\n    dropHint.innerHTML")
  assert.ok(start > 0)
  const block = html.slice(start, html.indexOf('} else {', start))
  assert.ok(block.indexOf('athleteOpenVideoBtn') > 0)
  assert.ok(block.indexOf('athleteOpenVideoBtn') < block.indexOf('athFilmGuide'))
  assert.ok(html.includes('foldedByDefault: VC_ATHLETE_INSTANT'))
  assert.equal(FILM_GUIDE_FOLDED_LABEL, 'Sådan filmer du (6 punkter)')
})

test('4017: BANE og EKSPORT skjules for atleten indtil der findes en bane', () => {
  assert.ok(html.includes("getElementById('vcTabReview').hidden = ATHLETE && !path"))
  assert.ok(html.includes("getElementById('vcTabExport').hidden = ATHLETE && !path"))
  assert.ok(html.includes('#vcWorkspaceTabs button[hidden] { display:none; }'))
})
