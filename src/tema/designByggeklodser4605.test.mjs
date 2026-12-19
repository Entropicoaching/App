// Ordre 4605: knapper og kort bruger tokens, og de ændrede filer har ingen hårdkodede farver.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const kilde = sti => readFileSync(new URL('../' + sti, import.meta.url), 'utf8')
const AENDREDE = [
  'tema/byggeklodser.mjs',
  'entropi2/home/homeStyles.mjs',
  'entropi2/home/HomeSession.mjs',
  'entropi2/home/AthleteHome.mjs',
  'entropi2/home/today/TodayCard.mjs',
  'entropi2/analysis/Analysis.mjs',
  'entropi2/session/sessionView.mjs',
  'entropi2/styles.mjs',
]
// Fast farve: hex eller rgb(a) med tal. rgba(var(--e-...-rgb), a) er et token.
const FAST_FARVE = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/

test('designByggeklodser4605: ingen hårdkodede farver i de ændrede filer', () => {
  for (const sti of AENDREDE) {
    const linjer = kilde(sti).split('\n').filter(l => !l.trim().startsWith('//'))
    const fund = linjer.filter(l => FAST_FARVE.test(l))
    assert.deepEqual(fund, [], sti)
  }
})

test('designByggeklodser4605: byggeklodsernes farver er tema-variabler', async () => {
  const { klods, farve } = await import('./byggeklodser.mjs')
  for (const v of Object.values(farve)) assert.match(v, /var\(--e-/)
  const farveFelter = ['background', 'color', 'border', 'borderColor', 'boxShadow']
  for (const [navn, stil] of Object.entries(klods)) for (const felt of farveFelter) {
    if (stil[felt] == null || stil[felt] === 0) continue
    assert.match(String(stil[felt]), /var\(--e-|^transparent$|^none$/, `${navn}.${felt}`)
  }
  for (const navn of ['knapPrimaer', 'knapSekundaer', 'kort', 'sektionsOverskrift', 'tal', 'enhed', 'tomTilstand']) assert.ok(klods[navn], navn)
  assert.ok(klods.knapPrimaer.minHeight >= 44 && klods.knapSekundaer.minHeight >= 44)
})

test('designByggeklodser4605: Hjems knapper og kort er byggeklodserne', async () => {
  const { klods } = await import('./byggeklodser.mjs')
  const { homeStyles } = await import('../entropi2/home/homeStyles.mjs')
  for (const [hjem, kl] of [['primary', 'knapPrimaer'], ['secondary', 'knapSekundaer'], ['card', 'kort'], ['heading', 'sektionsOverskrift']])
    for (const felt of ['background', 'color', 'border', 'borderRadius', 'minHeight', 'fontSize'])
      if (klods[kl][felt] !== undefined) assert.equal(homeStyles[hjem][felt], klods[kl][felt], `${hjem}.${felt}`)
  assert.equal(homeStyles.card.padding, 20)
})

test('designByggeklodser4605: Fremgang, Pas og Kost bruger byggeklodserne', () => {
  const analyse = kilde('entropi2/analysis/Analysis.mjs')
  assert.match(analyse, /klods\.knapPrimaer/)
  assert.match(analyse, /klods\.knapSekundaer/)
  assert.match(analyse, /style: klods\.kort/)
  assert.doesNotMatch(analyse, /borderRadius: 4\b/)
  assert.match(kilde('entropi2/session/sessionView.mjs'), /sessionStyle \+ byggeklodserCss\.pas/)
  assert.match(kilde('entropi2/styles.mjs'), /byggeklodserCss\.kost/)
})

test('designByggeklodser4605: Pas og Kost får samme hjørner som Hjem', async () => {
  const { byggeklodserCss, hjoerne } = await import('./byggeklodser.mjs')
  assert.match(byggeklodserCss.pas, new RegExp(`\\.e2-session \\.card\\{border-radius:${hjoerne.kort}px\\}`))
  assert.match(byggeklodserCss.pas, new RegExp(`\\.e2-session button[^{]*\\{border-radius:${hjoerne.knap}px\\}`))
  assert.match(byggeklodserCss.kost, new RegExp(`\\.e2-nutrition \\.card\\{border-radius:${hjoerne.kort}px\\}`))
  assert.doesNotMatch(byggeklodserCss.pas + byggeklodserCss.kost, FAST_FARVE)
})

test('designByggeklodser4605: tal med enhed og tom tilstand', async () => {
  const { talMedEnhed, tomTilstand, klods } = await import('./byggeklodser.mjs')
  const h = (type, props, ...children) => ({ type, props, children })
  const tal = talMedEnhed(h, '90,7', 'kg')
  assert.equal(tal.children[0].props.style, klods.tal)
  assert.equal(tal.children[1].children[0], 'kg')
  assert.equal(talMedEnhed(h, '5', '').children[1], null)
  const tom = tomTilstand(h, 'Intet endnu')
  assert.equal(tom.props.style.border, klods.tomTilstand.border)
  assert.equal(tom.children[0], 'Intet endnu')
})
