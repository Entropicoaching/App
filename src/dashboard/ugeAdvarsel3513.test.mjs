// Ordre 3513: coachen ser data.warning fra draft-next-week efter gem. Kun syntetiske data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('./ProgramTab.jsx', import.meta.url), 'utf8')
const gemGren = source.slice(source.indexOf("body: { mode: 'commit', athlete_id: athleteId"))

test('e2-vejen viser data.warning på dansk under "Ugen er gemt"', () => {
  assert.match(gemGren, /data\.warning/)
  assert.match(gemGren, /showFlash\(`Ugen er gemt til atleten, men: \$\{advarsel\}`, 'warning'\)/)
})

test('uden advarsel står stadig kun "Ugen er gemt til atleten"', () => {
  assert.match(gemGren, /showFlash\('Ugen er gemt til atleten', 'success'\)/)
})

test('advarslen vises før kladden lukkes', () => {
  assert.ok(gemGren.indexOf('data.warning') < gemGren.indexOf('setWeekDraft(null)'))
})
