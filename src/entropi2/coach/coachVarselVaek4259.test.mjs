// Ordre 4259: når coachen svarer, fjerner (markér læst) eller fortryder, hentes indbakken igen ét sted (reloadOverview,
// Dashboards refreshCoachInbox), så tal i bjælken, prik på Beskeder og banner følger samme læsning. Kildeprøve.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const kilde = readFileSync(new URL('./CoachScreen.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n')

test('4259: én hentIgen kalder reloadOverview, og svar, Fjern og Fortryd bruger den', () => {
  assert.equal((kilde.match(/props\.reloadOverview\)\.catch/g) ?? []).length, 1, 'kun ét sted kalder reloadOverview efter en skrivning')
  assert.match(kilde, /const hentIgen = \(\) => \{ if \(typeof props\.reloadOverview === 'function'\)/)
  assert.match(kilde, /if \(laest\.length\) Promise\.all\(laest\)\.then\(hentIgen, hentIgen\)/, 'Fjern henter igen, når beskederne er læst')
  assert.match(kilde, /fortrydDb\(\{ batch, coachId, client: props\.notesClient \}\)\n\s+if \(batch\.beskeder\.length\) hentIgen\(\)/, 'Fortryd henter igen')
  assert.match(kilde, /onSvarSendt: \(row, naeste\) => \{[^\n]*hentIgen\(\) \}/, 'svar fra Indbakken henter igen')
})

test('4259: ingen ny tæller ved siden af', () => {
  assert.doesNotMatch(kilde, /useState\([^)]*\)[^\n]*(varsel|ulaestTal|prikTal)/i)
})
