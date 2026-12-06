import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ordre 2947 (Marc 4. dec.: "satte en triplle ind på dødløft og den cuttede sidste rep af"). Rækkens bar_path havde
// to opture og derefter 5 s, hvor sporet stod stille ved gulvet, og quality_flags var tom. Mister sporeren stangen,
// holder den sidste sikre punkt og mærker billederne ugyldige (startMultipointTracking, path.valid false). Finder den
// først stangen igen ved gulvet, eller slet ikke før klippets slut, ligner hullet hvile: analysen talte to løft i
// stilhed. Prøven kræver, at et sådant tab enten tælles som 3 eller meldes (analysis.lost, kvalitetsflaget
// tracker_lost, coachens og atletens tekst "Sporingen mistede stangen").
const html = readFileSync(new URL('../public/videocoach.html', import.meta.url), 'utf8')
const skaer = (fra, til) => { const a = html.indexOf(fra), b = html.indexOf(til, a); assert.ok(a > 0 && b > a, `findes i videocoach.html: ${fra.slice(0, 40)}`); return html.slice(a, b) }

const analyse = new Function('path', 'canvas', 'cmPerPx', `const buildVisualBarPath = () => [], updateCleanReviewUI = () => {};
${skaer('function analyzeCleanPath(path) {', 'function analyzePath(path) {')}
  return analyzeCleanPath(path)`)

const glat = x => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c) }
const R = 85, CM = 45 / (2 * R), FPS = 30
// dødløft touch and go fra gulvet: op, 0,3 s i toppen, 0,9 s ned, 0,1 s på gulvet (som video:regression --saet=gulv)
function saet(hale = 5) {
  const top = 440, bund = 800, led = []
  let T = 1
  for (const o of [0.90, 0.97, 1.05]) { led.push({ a: T, b: T + o, fra: bund, til: top, op: true }); T += o + 0.3; led.push({ a: T, b: T + 0.9, fra: top, til: bund }); T += 0.9 + 0.1 }
  const y = t => { let v = bund; for (const s of led) { if (t >= s.b) v = s.til; else if (t >= s.a) { v = s.fra + (s.til - s.fra) * glat((t - s.a) / (s.b - s.a)); break } else break } return v }
  return { y, slut: T - 0.1 + hale, opture: led.filter(s => s.op) }
}
// banen som sporeren gemmer den, når stangen tabes i [fra, til]: sidste sikre punkt holdes, billederne er ugyldige
function bane(s, tab) {
  const times = Array.from({ length: Math.floor(s.slut * FPS) }, (_, k) => k / FPS)
  const valid = times.map(t => !(t >= tab[0] && t <= tab[1]))
  const pts = times.map(t => ({ x: 360, y: s.y(t) }))
  let hold = null
  for (let i = 0; i < pts.length; i++) { if (valid[i]) hold = pts[i]; else pts[i] = { ...hold } }
  const path = { pts, times, raw: { pts, times, valid, start: times[0], end: times.at(-1), cam: null }, analysisSession: { schema: 1, lift: 'deadlift' } }
  analyse(path, { width: 720 }, CM)
  return path
}
const meldt = path => (path.analysis.lost || []).length > 0

test('stangen tabes ved gulvet før rep 3 og ses først igen på gulvet efter det: 3 talt eller tabet meldt', () => {
  const s = saet(), o = s.opture[2]
  const p = bane(s, [o.a - 0.1, o.b + 1.3])
  assert.ok(p.reps.length === 3 || meldt(p), `reps ${p.reps.length}, analysis.lost ${JSON.stringify(p.analysis.lost)}`)
  if (meldt(p)) assert.ok(p.analysis.lost[0].seconds >= 2, 'tabets længde står i sekunder')
})

test('klippet slutter, mens stangen stadig er tabt (kort efter rep 3): 3 talt eller tabet meldt', () => {
  const s = saet(0.2), o = s.opture[2]
  const p = bane(s, [o.a - 0.1, s.slut + 1])
  assert.ok(p.reps.length === 3 || meldt(p), `reps ${p.reps.length}, analysis.lost ${JSON.stringify(p.analysis.lost)}`)
})

test('uden tab er intet meldt, og tallene er som før', () => {
  const s = saet()
  const p = bane(s, [-1, -1])
  assert.equal(p.reps.length, 3)
  assert.equal((p.analysis.lost || []).length, 0)
})

test('et kort tab (under 0,5 s) i hvile meldes ikke', () => {
  const s = saet()
  const p = bane(s, [11, 11.4])
  assert.equal(p.reps.length, 3)
  assert.equal((p.analysis.lost || []).length, 0)
})

test('kvalitetsflaget tracker_lost sættes ved et meldt tab, og coach og atlet får teksten', () => {
  const flagFn = new Function(`${skaer('function vcV3QualityFlags(', '\nfunction ')}\nreturn vcV3QualityFlags`)()
  assert.deepEqual(flagFn({ lowConfPct: 4, reps: [{}, {}], vals: {}, lost: [{ seconds: 2.3 }] }), ['tracker_lost'])
  assert.deepEqual(flagFn({ lowConfPct: 4, reps: [{}, {}], vals: {}, lost: [] }), [])
  // sporingens loft (10 s uden godkendt billede) stoppede den efter rep 2: også meldt
  assert.deepEqual(flagFn({ lowConfPct: 4, reps: [{}, {}], vals: {}, lost: [], stopped: true }), ['tracker_lost'])
  assert.deepEqual(flagFn({ lowConfPct: 20, reps: [], vals: { positionModelQualityPct: 30 }, lost: [] }),
    ['tracker_lost', 'rep_segmentation_uncertain', 'position_measurement_uncertain'])
  const modal = readFileSync(new URL('./dashboard/VideoReviewModal.jsx', import.meta.url), 'utf8')
  assert.match(modal, /tracker_lost: 'Sporingen mistede stangen/)
  assert.match(skaer('showInstantResult = path => {', 'const athleteSubmitSheet'), /sporingen mistede stangen/)
})
