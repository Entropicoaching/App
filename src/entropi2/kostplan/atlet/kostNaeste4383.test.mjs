// 4383 (fund i 4379: "kl. 21 viser Kost i dag stadig Næste: Morgenmad, når kun et senere måltid er spist"):
// næste måltid følger planens rækkefølge og tiden, ikke kun første uspiste.
import test from 'node:test'
import assert from 'node:assert/strict'
import { naesteMaaltid, maaltidSlut, kbhNu } from './kostIDagModel.mjs'

const plan = (...navne) => navne.map((name, i) => ({ id: 'm' + i, name }))
const fire = plan('Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad')
const aaben = (...spist) => meal => !spist.includes(meal.name) && !meal.blocked
const kl = (t, m = 0) => t * 60 + m

test('4383: kl. 07 uden noget spist er Morgenmad næste', () => {
  assert.equal(naesteMaaltid(fire, aaben(), kl(7))?.name, 'Morgenmad')
})
test('4383: kl. 21 med kun Aftensmad spist foreslås intet tidligere måltid', () => {
  assert.equal(naesteMaaltid(fire, aaben('Aftensmad'), kl(21)), null)
  // Også uden tid (en anden dag): intet før det senest spiste.
  assert.equal(naesteMaaltid(fire, aaben('Aftensmad'), null), null)
})
test('4383: et senere spist måltid springer de tidligere over', () => {
  assert.equal(naesteMaaltid(fire, aaben('Frokost'), kl(13))?.name, 'Mellemmåltid')
  assert.equal(naesteMaaltid(fire, aaben('Frokost'), null)?.name, 'Mellemmåltid')
  // 4379s plan (Mellemmåltid sidst): kl. 21 med kun Mellemmåltid spist er Morgenmad ikke næste.
  assert.equal(naesteMaaltid(plan('Morgenmad', 'Frokost', 'Mellemmåltid'), aaben('Mellemmåltid'), kl(21)), null)
})
test('4383: tiden springer måltider over, hvis tid er gået', () => {
  assert.equal(naesteMaaltid(fire, aaben(), kl(11, 59))?.name, 'Morgenmad')
  assert.equal(naesteMaaltid(fire, aaben(), kl(12))?.name, 'Frokost')
  assert.equal(naesteMaaltid(fire, aaben(), kl(15))?.name, 'Mellemmåltid')
  assert.equal(naesteMaaltid(fire, aaben('Mellemmåltid'), kl(19))?.name, 'Aftensmad')
  // Er alle resterende måltiders tid gået, er dagens sidste resterende måltid næste.
  assert.equal(naesteMaaltid(plan('Morgenmad', 'Frokost'), aaben(), kl(22))?.name, 'Frokost')
})
test('4383: alle spist giver intet næste; spærrede måltider tæller hverken som spist eller næste', () => {
  assert.equal(naesteMaaltid(fire, aaben('Morgenmad', 'Frokost', 'Mellemmåltid', 'Aftensmad'), kl(21)), null)
  const medSpaerret = fire.map(meal => meal.name === 'Aftensmad' ? { ...meal, blocked: true } : meal)
  assert.equal(naesteMaaltid(medSpaerret, aaben(), kl(7))?.name, 'Morgenmad')
  assert.equal(naesteMaaltid(medSpaerret, aaben('Morgenmad'), null)?.name, 'Frokost')
  assert.equal(naesteMaaltid([], aaben(), kl(7)), null)
  assert.equal(naesteMaaltid(undefined, aaben(), kl(7)), null)
})
test('4383: ukendte måltidsnavne har intet tidsslut; eftermiddag er ikke middag', () => {
  assert.equal(maaltidSlut({ name: 'Kylling med ris' }), Infinity)
  assert.equal(maaltidSlut({ name: 'Mellemmåltid' }), Infinity)
  assert.equal(maaltidSlut({ name: 'Eftermiddagssnack' }), kl(18))
  assert.equal(maaltidSlut({ name: 'Aftensmad' }), kl(23))
  assert.equal(naesteMaaltid(plan('Kylling med ris', 'Laks'), aaben(), kl(23))?.name, 'Kylling med ris')
})
test('4383: dansk dato og minut, også om vinteren og sommeren', () => {
  assert.deepEqual(kbhNu(new Date('2026-12-21T20:00:00Z')), { date: '2026-12-21', minut: kl(21) })
  assert.deepEqual(kbhNu(new Date('2026-12-21T23:30:00Z')), { date: '2026-12-22', minut: kl(0, 30) })
  assert.deepEqual(kbhNu(new Date('2026-07-01T05:00:00Z')), { date: '2026-07-01', minut: kl(7) })
})
