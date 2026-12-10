// Ordre 3832: enkel visning kan slås til med ét tryk fra velkomsten, samme gemmevej som Mig.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { isEnkelVisning, setEnkelVisning } from '../../enkelVisning.js'
import { EnkelVelkomstKnap, slaaEnkelTilFraVelkomst } from './EnkelVelkomstKnap.mjs'

const ATLET = { id: 'synthetic-a', name: 'Testatlet' }
const memory = () => {
  const map = new Map()
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), map }
}

test('3832: velkomsten har knappen Vis kun mit program, og ét tryk slår enkel visning til straks', () => {
  const storage = memory()
  const foer = renderToStaticMarkup(h(EnkelVelkomstKnap, { athlete: ATLET, storage }))
  assert.match(foer, /data-enkel-velkomst-knap/)
  assert.match(foer, /Vis kun mit program/)
  assert.equal(isEnkelVisning(ATLET, storage), false)
  assert.equal(slaaEnkelTilFraVelkomst(ATLET, storage), true)
  assert.equal(isEnkelVisning(ATLET, storage), true)
  assert.equal(isEnkelVisning({ id: 'anden' }, storage), false)
  const efter = renderToStaticMarkup(h(EnkelVelkomstKnap, { athlete: ATLET, storage }))
  assert.doesNotMatch(efter, /data-enkel-velkomst-knap/)
  assert.match(efter, /Enkel visning er slået til\. Du slår den fra igen under Mere, Mig\./)
  // Fra igen samme sted som i dag: Mig bruger setEnkelVisning(id, false).
  setEnkelVisning(ATLET.id, false, storage)
  assert.equal(isEnkelVisning(ATLET, storage), false)
  assert.match(renderToStaticMarkup(h(EnkelVelkomstKnap, { athlete: ATLET, storage })), /data-enkel-velkomst-knap/)
})

test('3832: afvist lager og coachens valg giver ingen falsk til-tilstand', () => {
  const afvist = { getItem: () => null, setItem() { throw new Error('fuld') }, removeItem() {} }
  assert.equal(slaaEnkelTilFraVelkomst(ATLET, afvist), false)
  const storage = memory()
  assert.equal(slaaEnkelTilFraVelkomst({ ...ATLET, enkel_visning: true }, storage), false)
  assert.equal(slaaEnkelTilFraVelkomst({ ...ATLET, enkel_visning: false }, storage), false)
  assert.equal(storage.map.size, 0)
  assert.match(renderToStaticMarkup(h(EnkelVelkomstKnap, { athlete: { ...ATLET, enkel_visning: true }, storage })), /Din coach har slået enkel visning til/)
  assert.equal(renderToStaticMarkup(h(EnkelVelkomstKnap, { athlete: { ...ATLET, enkel_visning: false }, storage })), '')
  assert.equal(renderToStaticMarkup(h(EnkelVelkomstKnap, { athlete: null, storage })), '')
})

test('3832: den levende velkomst viser knappen i introtrinnet', async () => {
  const { readFileSync } = await import('node:fs')
  const kilde = readFileSync(new URL('../../athlete/OnboardingGuide.jsx', import.meta.url), 'utf8')
  assert.match(kilde, /<EnkelVelkomstKnap athlete=\{athlete\} \/>/)
})
