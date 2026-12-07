import './sessionSaveRegister.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { sessionRecordFixture } from './sessionRecordFixture.mjs'
import { laesningStarter, bekraeftetEfter } from '../../athlete/bekraeftedeSaet.mjs'

// Ordre 3222 (F19): den rigtige skrivevej (persistSetLog) stempler sættet, når serveren har bekræftet det,
// så en sæt-log-læsning, der startede før, ikke lægger den gamle række oven på (se laesninger.js).
test('et gemt sæt stemples som bekræftet efter serverens svar', async t => {
  const f = sessionRecordFixture(t)
  const start = laesningStarter()
  await f.save(1, 95, 5)
  assert.deepEqual([...bekraeftetEfter(f.p.athlete.id, start)], [`${f.ex.id}_1`])
})
