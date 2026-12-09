import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ordre 3537: kildeprøver for ProgramTab (opvarmningsflueben og kommentarfelt). Syntetiske data, ingen netværk.
const kilde = readFileSync(process.env.PROGRAMTAB_KILDE || new URL('./ProgramTab.jsx', import.meta.url), 'utf8')

test('opvarmningsflueben nogles ikke paa raekkens indeks', () => {
  assert.ok(!kilde.includes('const k = `ws_${i}`'), 'fluebenets nogle maa ikke vaere ws_ plus indeks')
  assert.match(kilde, /const k = `ws_\$\{ws\.warmupOverride\?\.anbefalet \?\? ws\.weight\}`/)
})

test('kommentarfeltet vises ogsaa naar vurderingen er sat uden kommentar', () => {
  assert.ok(!kilde.includes('isCurrentWeek && !session.athlete_rating && !dismissedFeedback'), 'feltet maa ikke skjules af vurderingen alene')
  assert.match(kilde, /!\(session\.athlete_rating && typeof session\.athlete_comment === 'string' && session\.athlete_comment\.trim\(\)\) && !dismissedFeedback/)
})

test('med vurdering sat gemmes kommentaren med den eksisterende vurdering', () => {
  assert.match(kilde, /saveFeedback\(session\.id, session\.athlete_rating \? \{ rating: session\.athlete_rating, comment:/)
  assert.match(kilde, /\{!session\.athlete_rating && <div style=\{\{ marginBottom: '0\.75rem' \}\}>/)
})
