// Ordre 4455 (fund i 4445; Marc 18. dec. kl. 21:24: "der skal være både en kontrol men også en mulighed for individuel variation").
// Entropi 2's Kost & mål bruger ClaudeWeek; coachen skal også her se atletens valgte retter og "vil ikke have" (KostCoachValg4436).
// Kun læsning; uden valgtabellerne vises intet. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { coachValgView } from './KostCoachValg4436.mjs'

const kilde = readFileSync(new URL('./ClaudeWeek.mjs', import.meta.url), 'utf8')

test('4455: ClaudeWeek kobler KostCoachValg4436 med client, athlete og today', () => {
  assert.match(kilde, /import KostCoachValg4436 from '\.\/KostCoachValg4436\.mjs'/)
  assert.match(kilde, /h\(KostCoachValg4436, \{ key: 'valg-4455', client, athlete, today \}\)/)
})

test('4455: valg og ønsker står ved siden af de tilpassede dage, både med og uden "Generér næste uge"', () => {
  const retur = kilde.slice(kilde.lastIndexOf('const valg = naesteUgeValg'))
  assert.equal((retur.match(/view, valgOgOensker, dage\)/g) ?? []).length, 2)
})

test('4455: uden rækker eller tabel giver visningen intet', () => {
  assert.equal(coachValgView(null), null)
  assert.equal(coachValgView({ fra: null, maaltider: [], oensker: [] }), null)
})

test('4455: valgmodellen hentes stadig kun, når fanen læser (ingen statisk import i ClaudeWeek)', () => {
  assert.ok(!/^import .*vaelgModel4424/m.test(kilde))
})
