// Ordre 3327 (Marc 7. dec.: enkel visning med ét tryk på Pas lavet til forvirrede atleter).
// Efter "Pas lavet" kan passet få 1 til 5 og en note med Hjems egen skriver (homeSessionRating); kan springes over.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EnkelUge from './EnkelUge.mjs'
import { lavVurdering, VurderingLinje, glemVurderinger } from './enkelVurdering.mjs'
import { writeSessionRating } from '../home/homeSessionRating.mjs'
// Syntetisk læser af planens RPE; den rigtige trækker Supabase med ind.
const parsePlannedRpe = text => { const m = /(?:RPE\s*|@)(\d+(?:[.,]5)?)/i.exec(String(text ?? '')); return m ? Number(m[1].replace(',', '.')) : null }

const squat = { id: 'e1', name: 'Squat', sets: 2, reps: '5', intensity: 'RPE 8', recommended_weight: 80 }
const baenk = { id: 'e2', name: 'Bænkpres', sets: 1, reps: '6', intensity: '@7', recommended_weight: 60 }
const uge = { id: 'w1', start_date: '2026-11-30', sessions: [
  { id: 's1', title: 'Pas 1', weekday: 0, exercises: [squat] },
  { id: 's2', title: 'Pas 2', weekday: 3, exercises: [baenk] },
] }
const lavetLogs = [{ exercise_id: 'e1', set_number: 1 }, { exercise_id: 'e1', set_number: 2 }, { exercise_id: 'e2', set_number: 1 }]
const vent = () => new Promise(resolve => setImmediate(resolve))
async function settle() { for (let i = 0; i < 10; i++) await vent() }

// Falsk tjenestegrænse med samme form som Supabase: update(...).eq('id', ...).select('id').
function falskKlient({ fejl = false } = {}) {
  const kald = []
  return { kald, from(table) { return { update(values) { return { eq(col, id) { return { async select() {
    kald.push({ table, values, col, id })
    return fejl ? { data: null, error: { message: 'nej' } } : { data: [{ id }], error: null }
  } } } } } } } }
}

test('3327: linjen står kun efter "Pas lavet" og kun med en skriver', () => {
  glemVurderinger()
  const uden = renderToStaticMarkup(h(EnkelUge, { week: uge, exerciseLogs: [], parsePlannedRpe, gem: () => {}, vurder: () => true }))
  assert.doesNotMatch(uden, /Hvordan gik det\?/)
  const lavet = renderToStaticMarkup(h(EnkelUge, { week: uge, exerciseLogs: lavetLogs, parsePlannedRpe, gem: () => {}, vurder: () => true }))
  assert.equal(lavet.match(/Hvordan gik det\?/g).length, 2)
  assert.equal(lavet.match(/data-enkel-vurdering-tal/g).length, 10)
  assert.match(lavet, /Kort note \(valgfri\)/)
  assert.match(lavet, /Spring over/)
  assert.doesNotMatch(renderToStaticMarkup(h(EnkelUge, { week: uge, exerciseLogs: lavetLogs, parsePlannedRpe, gem: () => {} })), /Hvordan gik det/)
  assert.doesNotMatch(renderToStaticMarkup(h(EnkelUge, { week: uge, exerciseLogs: lavetLogs, parsePlannedRpe, gem: () => {}, vurder: () => true, readOnly: true })), /Hvordan gik det/)
})

test('3327: et tryk gemmer tal og note med homeSessionRating på det rigtige pas', async () => {
  glemVurderinger()
  const klient = falskKlient()
  let tegn = 0
  const ctl = lavVurdering({ vurder: (id, rating, comment) => writeSessionRating({ sessionId: id, rating, comment, client: klient }), onChange: () => { tegn++ } })
  const [s1, s2] = uge.sessions
  ctl.note(s1, '  tung dag  ')
  assert.equal(ctl.giv(s1, 4), true)
  assert.equal(ctl.giv(s1, 2), false, 'et nyt tryk mens det gemmer ignoreres')
  assert.equal(ctl.giv(s2, 5), true, 'et andet pas har sin egen tilstand')
  assert.equal(ctl.tilstand(s1).status, 'gemmer')
  await settle()
  assert.deepEqual(klient.kald, [
    { table: 'sessions', values: { athlete_rating: 4, athlete_comment: 'tung dag' }, col: 'id', id: 's1' },
    { table: 'sessions', values: { athlete_rating: 5, athlete_comment: null }, col: 'id', id: 's2' },
  ])
  assert.equal(ctl.tilstand(s1).status, 'gemt')
  assert.ok(tegn > 0)
  assert.match(renderToStaticMarkup(h(VurderingLinje, { ctl, session: s1 })), /Gemt: 4 af 5/)
  // Noten skrevet efter tallet gemmes med samme tal, når feltet forlades; uændret note skrives ikke igen.
  ctl.note(s2, 'let')
  assert.equal(ctl.gemNote(s2), true)
  await settle()
  assert.deepEqual(klient.kald.at(-1).values, { athlete_rating: 5, athlete_comment: 'let' })
  assert.equal(ctl.gemNote(s2), false)
  assert.equal(ctl.giv(s1, 9), false)
})

test('3327: spring over skjuler linjen og skriver intet', async () => {
  glemVurderinger()
  const kald = []
  const ctl = lavVurdering({ vurder: (...a) => { kald.push(a); return true } })
  const s1 = uge.sessions[0]
  assert.equal(ctl.spring(s1), true)
  assert.equal(renderToStaticMarkup(h(VurderingLinje, { ctl, session: s1 })), '')
  assert.equal(ctl.gemNote(s1), false)
  await settle()
  assert.deepEqual(kald, [])
})

test('3327: en eksisterende vurdering vises med tal og note, uden "Spring over"', () => {
  glemVurderinger()
  const ctl = lavVurdering({ vurder: () => true })
  const session = { ...uge.sessions[0], athlete_rating: 3, athlete_comment: 'ok' }
  const html = renderToStaticMarkup(h(VurderingLinje, { ctl, session }))
  assert.match(html, /Gemt: 3 af 5/)
  assert.match(html, /aria-pressed="true"[^>]*aria-label="3 af 5"/)
  assert.match(html, /value="ok"/)
  assert.doesNotMatch(html, /Spring over/)
})

test('3327: fejl ved gem viser besked, og et nyt tryk prøver igen', async () => {
  glemVurderinger()
  const klient = falskKlient({ fejl: true })
  const ctl = lavVurdering({ vurder: (id, rating, comment) => writeSessionRating({ sessionId: id, rating, comment, client: klient }) })
  const s1 = uge.sessions[0]
  ctl.giv(s1, 2)
  await settle()
  assert.equal(ctl.tilstand(s1).status, 'fejl')
  assert.match(renderToStaticMarkup(h(VurderingLinje, { ctl, session: s1 })), /role="alert"[^>]*>Vurderingen blev ikke gemt/)
  // Et kastet kald eller et andet svar end true tæller også som fejl.
  const kaster = lavVurdering({ vurder: () => { throw new Error('net') } })
  kaster.giv(s1, 3); await settle()
  assert.equal(kaster.tilstand(s1).status, 'fejl')
  const udefineret = lavVurdering({ vurder: () => undefined })
  udefineret.giv(s1, 3); await settle()
  assert.equal(udefineret.tilstand(s1).status, 'fejl')
  assert.equal(ctl.giv(s1, 2), true)
})

test('3327: Hjem og Program bruger den eksisterende skriver, ingen ny skrivning', () => {
  const home = readFileSync(new URL('../home/HomeSession.mjs', import.meta.url), 'utf8')
  assert.match(home, /vurder: typeof latest\.current\.rateSession === 'function'/)
  const program = readFileSync(new URL('./ProgramEnkel.mjs', import.meta.url), 'utf8')
  assert.match(program, /props\.saveFeedback\(id, \{ rating, comment: comment \|\| null \}\) : writeSessionRating\(/)
  const linje = readFileSync(new URL('./enkelVurdering.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(linje, /supabase|\.from\(|\.update\(/)
})

test('3882: skalaen 1 til 5 forklares i ord ved knapperne', () => {
  glemVurderinger()
  const ctl = lavVurdering({ vurder: () => true })
  const html = renderToStaticMarkup(h(VurderingLinje, { ctl, session: uge.sessions[0] }))
  assert.match(html, /meget tungt/)
  assert.match(html, /rigtig godt/)
  assert.match(html, /aria-label="1 af 5, meget tungt"/)
  assert.match(html, /aria-label="5 af 5, rigtig godt"/)
  assert.match(html, /aria-label="3 af 5"/)
})
