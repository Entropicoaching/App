import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Ordre 2964 (Marc 16. nov.: "så skal videocoach dæleme også virke"). 2947 meldte, at sporingen mistede stangen i rep 3
// af en triple, men fandt den ikke selv igen. Målt: genfindingen har skiven igen 0 til 0,07 s efter, at den kan ses, men
// dødløftsporingens loft stoppede efter 10 s på uret uden godkendt billede. Mens stangen er tabt, søges der dyrt i hvert
// billede, så 10 s var kun 1 til 2,5 s video, og i en triple med hvile bagefter stoppede sporingen 0,1 s før skiven kunne
// ses igen på gulvet. Prøven kræver, at loftet ikke stopper, mens billederne kommer, og tabet er kortere end 6 s video.
const html = readFileSync(new URL('../public/videocoach.html', import.meta.url), 'utf8')
const skaer = (fra, til) => { const a = html.indexOf(fra), b = html.indexOf(til, a); assert.ok(a > 0 && b > a, `findes i videocoach.html: ${fra.slice(0, 40)}`); return html.slice(a, b) }
const stop = () => new Function(`${skaer('const VC_LOST_FRAME_MS=', 'async function startMultipointTracking(')}
  return vcLostBudgetStop`)()

test('2964: loftet stopper ikke en genfinding, der stadig får billeder (langsom maskine, 2,4 s tabt)', () => {
  // 72 tabte billeder à 170 ms søgning: 12 s på uret, 2,4 s video, sidste billede for 170 ms siden
  assert.equal(stop()({ sinceFrameMs: 170, sinceAcceptedMs: 12240, lostMediaS: 2.4 }), false)
})

test('2964: loftet stopper stadig, når billederne går i stå, efter 6 s tabt video og efter 40 s på uret', () => {
  const s = stop()
  assert.equal(s({ sinceFrameMs: 10001, sinceAcceptedMs: 10001 }), true)
  assert.equal(s({ sinceFrameMs: 0, sinceAcceptedMs: 0, lostMediaS: 6 }), true)
  assert.equal(s({ sinceFrameMs: 200, sinceAcceptedMs: 40001, lostMediaS: 3 }), true)
  assert.equal(s({ sinceFrameMs: 0, sinceAcceptedMs: 0, lostMediaS: 5.9 }), false)
})

test('2964: sporeren bruger loftet både på uret og i video, og genfindingen kræver stadig et sikkert fund', () => {
  const spor = skaer('async function startMultipointTracking(', 'async function startBarTracking(')
  assert.match(spor, /vcLostBudgetStop\(\{sinceFrameMs:now-lastFrameRealMs,sinceAcceptedMs:now-lastAcceptedRealMs\}\)/)
  assert.match(spor, /lostMediaS:tNow-lastAcceptedMediaT/)
  assert.doesNotMatch(spor, /performance\.now\(\)-lastAcceptedRealMs>/)
  // uændret fra 2031v: tilbagefangsten fortsætter kun på et sikkert, entydigt fund set to gange samme sted
  assert.match(spor, /const sure=found&&found\.score>=RL_HI\+\.03&&found\.score-found\.second>=\.06/)
  // uændret fra 2947: tabet meldes, når stangen ikke findes igen
  assert.match(html, /flags\.push\('tracker_lost'\)/)
})
