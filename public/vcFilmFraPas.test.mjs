// Ordre 4154: atleten filmer sættet fra passet hele vejen. Modulets tilstande: forvalgt øvelse, Send til coach
// straks efter valg af video, forkert fil, og markeringen af det sendte sæt, som passet læser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as vc from './vcFilmFraPas.mjs'
import * as pas from '../src/entropi2/session/filmSendt4154.mjs'

const lager = () => {
  const m = new Map()
  return { m, getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}
const NU = Date.parse('2026-12-13T15:00:00Z')

test('4154: passet og videosiden bruger samme nøgler', () => {
  assert.equal(vc.FILM_SAET_KEY, pas.FILM_SAET_KEY)
  assert.equal(vc.FILM_SENDT_KEY, pas.FILM_SENDT_KEY)
})

test('4154: øvelsens navn giver videosidens løft; ukendt øvelse vælges ikke', () => {
  assert.equal(vc.liftFraOevelse('Squat'), 'Squat')
  assert.equal(vc.liftFraOevelse('Pause squat'), 'Squat')
  assert.equal(vc.liftFraOevelse('Bænkpres'), 'Bænkpres')
  assert.equal(vc.liftFraOevelse('Dødløft'), 'Dødløft')
  assert.equal(vc.liftFraOevelse('Sumo dødløft'), 'Sumo dødløft')
  assert.equal(vc.liftFraOevelse('Rows'), null)
  assert.equal(vc.liftFraOevelse(undefined), null)
})

test('4154: konteksten fra passet læses kun frisk (15 min); sendt flytter sættet til listen og fjerner konteksten', () => {
  const s = lager()
  pas.gemFilmSaet(s, { athleteId: 'a', sessionId: 'p', exerciseId: 'e1', exerciseName: 'Squat', setNumber: 2 }, NU)
  assert.equal(vc.laesFilmSaet(s, NU + 60000).setNumber, 2)
  assert.equal(vc.laesFilmSaet(s, NU + 16 * 60000), null, 'gammel kontekst hæftes ikke på en ny video')
  assert.equal(vc.markerSendt(s, NU + 60000), true)
  assert.equal(s.getItem(vc.FILM_SAET_KEY), null, 'næste video hæftes ikke på samme sæt')
  assert.equal(vc.markerSendt(s, NU + 120000), false, 'uden kontekst skrives intet')
  assert.deepEqual(pas.sendteSaet(s, { athleteId: 'a', sessionId: 'p', exerciseId: 'e1' }, NU + 120000), [2])
  assert.deepEqual(pas.sendteSaet(s, { athleteId: 'b', sessionId: 'p', exerciseId: 'e1' }, NU + 120000), [], 'anden atlet ser intet')
  assert.deepEqual(pas.sendteSaet(s, { athleteId: 'a', sessionId: 'p', exerciseId: 'e1' }, NU + 19 * 3600000), [], 'næste dag er markeringen væk')
  assert.equal(pas.sendtTekst([2, 3]), 'Video sendt til coach ✓ · sæt 2, 3')
  assert.equal(pas.sendtTekst([]), '')
})

test('4154: ødelagt eller blokeret lager giver ingen fejl', () => {
  const blok = { getItem() { throw Error('blokeret') }, setItem() { throw Error('blokeret') }, removeItem() {} }
  assert.equal(vc.laesFilmSaet(blok, NU), null)
  assert.equal(vc.markerSendt(blok, NU), false)
  assert.equal(pas.gemFilmSaet(blok, { exerciseId: 'e1' }, NU), false)
  assert.deepEqual(pas.sendteSaet({ getItem: () => '{ikke json' }, { exerciseId: 'e1' }, NU), [])
})

test('4154: forkert filtype genkendes; tom type (nogle Android) slippes igennem', () => {
  assert.equal(vc.erForkertFil({ type: 'text/plain' }), true)
  assert.equal(vc.erForkertFil({ type: 'image/jpeg' }), true)
  assert.equal(vc.erForkertFil({ type: 'video/mp4' }), false)
  assert.equal(vc.erForkertFil({ type: 'video/quicktime' }), false)
  assert.equal(vc.erForkertFil({ type: '' }), false)
})

// Lille DOM til knappen: kun det modulet bruger.
function miniDom() {
  const body = { dataset: {} }
  const doc = {
    body, defaultView: {},
    createElement: () => ({ hidden: false, disabled: false, attrs: {}, setAttribute(k, v) { this.attrs[k] = v } }),
  }
  const footer = { kids: [], appendChild(n) { this.kids.push(n) } }
  return { doc, body, footer }
}

test('4154: Send til coach står frem fra valgt video til analysen, ikke før video og ikke efter sendt', async () => {
  const { doc, body, footer } = miniDom()
  let sendt = 0, slip
  const r = vc.mountDirekteSend(doc, { footer, state: () => body.dataset.athleteState, bridgeReady: () => true, alert() {},
    upload: () => { sendt++; return new Promise(res => { slip = res }) } })
  const synlig = st => { body.dataset.athleteState = st; r.sync(); return !r.knap.hidden }
  assert.equal(synlig('empty'), false, 'ingen video endnu')
  for (const st of ['ready', 'target', 'confirm', 'error']) assert.equal(synlig(st), true, st)
  for (const st of ['analyzing', 'done', 'sent']) assert.equal(synlig(st), false, st)
  synlig('ready')
  assert.equal(r.knap.textContent, 'Send til coach')
  const klik = r.knap.onclick()
  assert.equal(r.knap.disabled, true, 'låst under sendingen')
  await r.knap.onclick()
  assert.equal(sendt, 1, 'dobbelttryk sender ikke to gange')
  slip(); await klik
  assert.equal(r.knap.disabled, false, 'fejl eller annullering: knappen kan bruges igen')
  assert.equal(body.dataset.direkteSend, 'true')
})

test('4154: uden forbindelse til appen siges det; intet sendes', async () => {
  const { doc, body, footer } = miniDom(); body.dataset.athleteState = 'ready'
  let besked = '', sendt = 0
  const r = vc.mountDirekteSend(doc, { footer, state: () => 'ready', bridgeReady: () => false, alert: m => { besked = m }, upload: () => { sendt++ } })
  await r.knap.onclick()
  assert.equal(sendt, 0); assert.match(besked, /Forbindelsen til appen er ikke klar/)
})

test('4154: videosiden kobler modulet i instant-flowet og markerer sendt efter kvitteringen', () => {
  const html = readFileSync(new URL('./videocoach.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  assert.match(html, /import \{ forvaelgLoeft, markerSendt, mountDirekteSend \} from '\.\/vcFilmFraPas\.mjs';/)
  assert.match(html, /if \(VC_ATHLETE_INSTANT && VC_V3_ATHLETE_BRIDGE\) \{\n\s*const lager = /)
  const start = html.indexOf('async function vcAthleteUploadAndGo()'), slut = html.indexOf('\n}\n', start)
  const fn = html.slice(start, slut)
  const kald = 'try { globalThis.vcFilmSendt?.(); } catch { /* kun lokal markering */ }'
  assert.ok(fn.includes(kald), 'markeringen har sin egen fangst og kræver ikke window')
  assert.ok(fn.indexOf("setAthleteState('sent'") < fn.indexOf(kald), 'markeres først efter Sendt')
  assert.ok(fn.indexOf(kald) < fn.indexOf('} catch (error) {'), 'kun ved succes')
  const load = html.slice(html.indexOf('function loadFile('), html.indexOf('function loadFile(') + 600)
  assert.ok(load.includes(`say('${vc.FORKERT_FIL_TEKST}')`), 'forkert fil: samme tekst som modulet')
})
