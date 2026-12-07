// Ordre 3067: kostlinjen tæller fra klientens første dag og viser danske datoer.
import test from 'node:test'
import assert from 'node:assert/strict'
import { kostDageLinje } from './CoachTeam.mjs'

const model = { nutritionFrom: '2026-12-03', asOf: '2026-12-09' }

test('3067: klient oprettet i dag tæller 1 af 1 dag med danske datoer', () => {
  assert.equal(kostDageLinje(model, 1, '2026-12-09'), 'Kost 09.12.2026 – 09.12.2026: 1/1 dag registreret.')
})
test('3067: klient oprettet midt i ugen tæller fra første dag', () => {
  assert.equal(kostDageLinje(model, 2, '2026-12-07'), 'Kost 07.12.2026 – 09.12.2026: 2/3 dage registreret.')
})
test('3067: ældre klient og manglende startdag giver hele ugen', () => {
  assert.equal(kostDageLinje(model, 4, '2026-11-01'), 'Kost 03.12.2026 – 09.12.2026: 4/7 dage registreret.')
  assert.equal(kostDageLinje(model, 4, undefined), 'Kost 03.12.2026 – 09.12.2026: 4/7 dage registreret.')
})
