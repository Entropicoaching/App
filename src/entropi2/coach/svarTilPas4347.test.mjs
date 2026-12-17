// Ordre 4347: "Se ved passet" finder altid passet, og målet står aldrig til næste klik. Syntetiske id'er og tekster.
import test from 'node:test'
import assert from 'node:assert/strict'
import { saetPasMaal, tagPasMaal, pasMaalILog, glemPasMaal } from './svarTilPas4342.mjs'
import { feedbackSvarIndhold, feedbackSvarForspand } from '../home/feedbackSvar4335.mjs'

const ATLET = 'atlet-syntetisk-4347'
const SVAR = feedbackSvarIndhold({ dato: '2026-01-05', titel: 'Dag 2 — Bænk', tekst: 'Tak, det giver mening.' })
const pas = (date, sessionTitle, weekNum) => ({ date, sessionTitle, weekNum })
const HENTET = [pas('2026-12-15', 'Dag 1 — Squat', 12), pas('2026-12-08', 'Dag 2 — Bænk', 11)]

test('passet findes ikke i de hentede logs: Log får besked, og målet glemmes', () => {
  assert.equal(saetPasMaal(ATLET, SVAR), true)
  assert.deepEqual(pasMaalILog(ATLET, HENTET), { mangler: true })
  assert.deepEqual(pasMaalILog(ATLET, []), { mangler: true })
  glemPasMaal()
  assert.equal(pasMaalILog(ATLET, HENTET), null)
  assert.equal(tagPasMaal(ATLET, feedbackSvarForspand('2026-01-05', 'Dag 2 — Bænk')), false)
})

test('passet findes i en hentet uge: Log får passet, og målet venter på, at svaret står på skærmen', () => {
  const aeldre = [...HENTET, pas('2026-01-05', 'Dag 2 — Bænk', 1)]
  saetPasMaal(ATLET, SVAR)
  assert.equal(pasMaalILog('anden-atlet', aeldre), null)
  assert.deepEqual(pasMaalILog(ATLET, aeldre), { pas: aeldre[2] })
  assert.equal(tagPasMaal(ATLET, feedbackSvarForspand('2026-01-05', 'Dag 2 — Bænk')), true)
  assert.equal(pasMaalILog(ATLET, aeldre), null)
})

test('uden mål gør Log intet', () => {
  glemPasMaal()
  assert.equal(pasMaalILog(ATLET, HENTET), null)
  assert.equal(pasMaalILog(ATLET, null), null)
})
