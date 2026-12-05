import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ordre 2940 (Marc 4. dec.: "satte en triplle ind på dødløft og den cuttede sidste rep af"). Videoen blev gemt
// som squat: siden lagde sidste løft fra localStorage (vc_lift, delt med coachens VideoCoach på samme adresse)
// ind i løftvælgeren, så atletens port "Vælg øvelse først" aldrig stod, og dødløftet blev sporet og gemt som squat.
// Prøver den levende genskabelse fra public/videocoach.html med en opdigtet side.
const html = readFileSync(new URL('../public/videocoach.html', import.meta.url), 'utf8')
const start = html.indexOf("try {\n  const A = localStorage.getItem('vc_athlete');")
const end = html.indexOf("document.getElementById('athleteSel').addEventListener('change'", start)
assert.ok(start > 0 && end > start, 'genskabelsen af atlet og løft findes i videocoach.html')
const genskab = new Function('document', 'localStorage', 'fillVariationSelect', 'variationSel', 'ATHLETE', html.slice(start, end))

function side(ATHLETE) {
  const felter = { athleteSel: { value: '' }, liftSel: { value: '' } }
  const gemt = { vc_athlete: 'Testatlet', vc_lift: 'Squat', vc_variation: 'competition_squat' }
  const variation = { value: '' }
  genskab({ getElementById: id => felter[id] }, { getItem: k => gemt[k] ?? null },
    (sel, lift, v) => { sel.value = lift ? v : '' }, variation, ATHLETE)
  return { loeft: felter.liftSel.value, variation: variation.value }
}

test('atleten får ikke et gammelt løft fra localStorage; løftet vælges til hver video', () => {
  assert.deepEqual(side(true), { loeft: '', variation: '' })
})

test('coachens VideoCoach husker stadig sidste løft og variation', () => {
  assert.deepEqual(side(false), { loeft: 'Squat', variation: 'competition_squat' })
})
