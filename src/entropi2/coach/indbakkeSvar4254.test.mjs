// Ordre 4254: svaret fra Indbakkens række gemmes samme sted som samtalen og Analyse-fanen. Syntetiske id'er.
import test from 'node:test'
import assert from 'node:assert/strict'
import { kanSvares, svarNoegle, sendBeskedSvar, sendVideoSvar } from './indbakkeSvar4254.mjs'

const ATLET = 'atlet-syntetisk-1'
function falskKlient(svar) {
  const kald = []
  const kaede = (tabel, op, payload) => {
    const trin = []
    const p = new Proxy({}, { get(_, key) {
      if (key === 'then') { kald.push({ tabel, op, payload, trin }); return (a, b) => Promise.resolve(svar({ tabel, op, payload, trin })).then(a, b) }
      return (...args) => { trin.push([key, ...args]); return p }
    } })
    return p
  }
  return { kald, from: tabel => ({ insert: v => kaede(tabel, 'insert', v), update: v => kaede(tabel, 'update', v), select: v => kaede(tabel, 'select', v) }) }
}

test('kun besked- og videorækker kan besvares; nøglen følger tiden', () => {
  assert.equal(kanSvares({ athlete: { id: ATLET }, item: { kind: 'message' } }), true)
  assert.equal(kanSvares({ athlete: { id: ATLET }, item: { kind: 'video' } }), true)
  assert.equal(kanSvares({ athlete: { id: ATLET }, tab: 'oversigt' }), false)
  assert.notEqual(svarNoegle({ key: 'k', item: { createdAt: '1' } }), svarNoegle({ key: 'k', item: { createdAt: '2' } }))
})

test('beskedsvar: samme insert som samtalen og sporet markeres læst', async () => {
  const klient = falskKlient(({ tabel, op, payload }) => op === 'insert'
    ? { data: { id: 'm1', ...payload }, error: null } : { error: null })
  const row = { athlete: { id: ATLET }, item: { kind: 'message', track: 'teknik' } }
  assert.equal(await sendBeskedSvar({ client: klient, row, text: '  Godt løft  ' }), true)
  assert.deepEqual(klient.kald[0].payload, { athlete_id: ATLET, sender_role: 'coach', content: 'Godt løft', category: 'teknik' })
  const laest = klient.kald.find(k => k.op === 'update')
  assert.deepEqual(laest.payload, { read_by_coach: true })
  assert.ok(laest.trin.some(t => t[0] === 'eq' && t[1] === 'category' && t[2] === 'teknik'))
  await assert.rejects(sendBeskedSvar({ client: klient, row, text: '   ' }))
})

test('beskedsvar uden bekræftelse fra databasen fejler', async () => {
  const klient = falskKlient(() => ({ data: null, error: null }))
  await assert.rejects(sendBeskedSvar({ client: klient, row: { athlete: { id: ATLET }, item: { kind: 'message' } }, text: 'Hej' }))
})

test('videosvar: Analyse-fanens svar (reply, shared) på den frisk læste række', async () => {
  const analyse = { id: 'v1', athlete_id: ATLET, client_analysis_id: 'c1', status: 'draft', athlete_feedback: null }
  const klient = falskKlient(({ op, payload }) => op === 'select' ? { data: analyse, error: null }
    : { data: { ...analyse, ...payload }, error: null })
  const row = { athlete: { id: ATLET }, item: { kind: 'video', video: { id: 'v1' } } }
  assert.equal(await sendVideoSvar({ client: klient, row, text: 'Hold brystet oppe' }), true)
  const opd = klient.kald.find(k => k.op === 'update')
  assert.equal(opd.payload.status, 'shared')
  assert.deepEqual(opd.payload.athlete_feedback.reply, [{ text: 'Hold brystet oppe', evidence_refs: ['coach_review'] }])
  assert.ok(opd.trin.some(t => t[0] === 'is' && t[1] === 'athlete_feedback'))
})

test('videosvar på en allerede delt video afvises', async () => {
  const klient = falskKlient(() => ({ data: { id: 'v1', athlete_id: ATLET, status: 'shared', athlete_feedback: {} }, error: null }))
  await assert.rejects(sendVideoSvar({ client: klient, row: { athlete: { id: ATLET }, item: { kind: 'video', video: { id: 'v1' } } }, text: 'Hej' }))
})

// Ordre 4258: rækken folder hele noten ud over svarfeltet, så den kan læses helt (rækkens uddrag er afkortet).
test('svarfeltet viser hele notens tekst over feltet', async () => {
  const { createElement: h } = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { IndbakkeSvar } = await import('./indbakkeSvar4254.mjs')
  const lang = 'Første linje af en lang syntetisk note. '.repeat(12) + 'SLUTORD'
  const html = renderToStaticMarkup(h(IndbakkeSvar, { row: { key: 'k', athlete: { id: ATLET, name: 'Syntetisk Atlet' }, item: { kind: 'message', detail: lang } }, client: {} }))
  assert.match(html, /data-coach-indbakke-note/)
  assert.ok(html.includes('SLUTORD'))
  const video = renderToStaticMarkup(h(IndbakkeSvar, { row: { key: 'v', athlete: { id: ATLET, name: 'X' }, item: { kind: 'video', detail: 'Video venter på feedback' } }, client: {} }))
  assert.doesNotMatch(video, /data-coach-indbakke-note/)
})
