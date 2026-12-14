// Ordre 3935 (Marc 12. dec.: "vi skal udvikle på coach og feedback siden af det"): forsiden ved 390 px og Siden sidst.
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'
import { alsoLine } from './coachAttention.mjs'
import AthleteOverview from './AthleteOverview.mjs'
import { laesSidst, sidstNote, nextSidst, sidstForklaring } from './sidenSidst.mjs'

const video = (id, created) => ({ id, athlete_id: athleteId, status: 'draft', source_mode: 'athlete_submission', created_at: created })
const props = (videos, tab) => {
  const p = productionFixture()
  p.coachMorningData.videos.rows = videos
  return { ...p, ...(tab ? { tab } : {}), onFjern: () => {}, today: day }
}

test('1: Nyt-noten i atletlisten brydes i stedet for at blive skåret over', () => {
  const athletes = [{ id: 'o-1', name: 'Syntetisk a', user_id: 'u-1', status: 'active', snooze_until: null }]
  const context = { day: '2026-11-28', athletes, plans: { 'o-1': [] }, calendarReady: true, complete: true, logs: { usable: true, complete: true, rows: [] }, actions: [], idag: [] }
  const html = render(h(AthleteOverview, { context, sidst: { 'o-1': { besked: 2, video: 2, kost: 1 } } }))
  const note = html.match(/<span data-u11-note="o-1"[^>]*>/)[0]
  assert.doesNotMatch(note, /text-overflow:ellipsis/)
  assert.doesNotMatch(note, /white-space:nowrap/)
})

test('1: krydset ligger uden for rækkens tekst (padding mindst kryds-bredde plus afstand)', () => {
  const html = render(h(CoachView, props([video('v1', `${day}T08:00:00Z`)])))
  const raekke = html.match(/<button[^>]*data-coach-action="[^"]*"[^>]*>/)[0]
  const pad = Number(raekke.match(/padding:6px (\d+)px 6px 12px/)?.[1])
  const kryds = html.match(/<button[^>]*data-coach-fjern="[^"]*"[^>]*>/)[0]
  const right = Number(kryds.match(/right:(\d+)px/)[1])
  assert.ok(pad >= right + 44 + 4, `padding ${pad} skal rumme kryds ved right ${right}`)
})

test('2: begge Fjern alle har samme mønster og siger hvad de fjerner', () => {
  const forside = render(h(CoachView, props([video('v1', `${day}T08:00:00Z`)])))
  assert.match(forside, /data-coach-fjern-alle="true"[^>]*>Fjern alle i Kræver dig i dag</)
  const indbakke = render(h(CoachView, props([video('v1', `${day}T08:00:00Z`)], 'inbox')))
  assert.match(indbakke, /data-coach-fjern-alle="true"[^>]*>Fjern alle i indbakken</)
})

test('3: Også-linjen siger tallet én gang og gentager ikke', () => {
  assert.equal(alsoLine(['1 ulæst besked', '1 ulæst teknikbesked', 'Video venter på feedback', 'Video venter på feedback']),
    'Også: 1 ulæst teknikbesked, 2 videoer venter på feedback')
  assert.equal(alsoLine(['1 ulæst besked', 'Video venter på feedback']), 'Også: video venter på feedback')
  assert.equal(alsoLine(['Video venter på feedback', 'Video venter på feedback']), null)
  assert.equal(alsoLine(['Check-in stoppet', 'Protein under målet', 'Protein under målet']), 'Også: protein under målet')
  assert.equal(alsoLine(['Kun én']), null)
})

test('4: Siden sidst tæller beskeder (kun fra atleten), træningsdage og check-in med tal', async () => {
  const tables = {
    messages: [{ athlete_id: 's-a', created_at: '2026-12-11T09:00:00Z', sender_role: 'athlete' }, { athlete_id: 's-a', created_at: '2026-12-11T10:00:00Z', sender_role: 'athlete' },
      { athlete_id: 's-a', created_at: '2026-12-11T11:00:00Z', sender_role: 'coach' }],
    exercise_logs: [{ athlete_id: 's-a', logged_at: '2026-12-11T10:00:00Z' }, { athlete_id: 's-a', logged_at: '2026-12-11T10:05:00Z' }, { athlete_id: 's-a', logged_at: '2026-12-12T10:00:00Z' }],
    weekly_checkin_v1: [{ athlete_id: 's-a', sent_at: '2026-12-11T20:00:00Z' }],
  }
  const client = { from: name => {
    const f = []
    const q = { select: () => q, in: (k, v) => { f.push(r => v.includes(r[k])); return q }, gte: (k, v) => { f.push(r => String(r[k]) >= v); return q },
      limit: async () => ({ data: (tables[name] ?? []).filter(r => f.every(x => x(r))), error: null }) }
    return q
  } }
  const ud = await laesSidst(client, ['s-a'], '2026-12-10T08:00:00.000Z')
  assert.deepEqual(ud['s-a'], { besked: 2, traening: 2, checkin: 1 })
  assert.equal(sidstNote(ud['s-a']), 'Nyt: 2 beskeder, 2 træningsdage, 1 check-in')
  assert.equal(sidstNote({ video: 1, besked: 1, traening: 1 }), 'Nyt: 1 besked, 1 video, 1 træningsdag')
})

test('4: første åbning og genåbning inden 30 min får en forklarende linje, senere åbning ingen', () => {
  assert.equal(nextSidst(null, '2026-12-12T08:00:00.000Z').mode, 'foerste')
  const gammel = { since: '2026-12-12T08:00:00.000Z', seenAt: '2026-12-12T08:00:00.000Z' }
  assert.equal(nextSidst(gammel, '2026-12-12T08:10:00.000Z').mode, 'genaabnet')
  assert.equal(nextSidst(gammel, '2026-12-13T08:00:00.000Z').mode, 'siden')
  assert.match(sidstForklaring('foerste'), /næste besøg står det nye/) // Ordre 4201: kortere tekst
  assert.match(sidstForklaring('genaabnet'), /forrige besøg/)
  assert.equal(sidstForklaring('siden'), null)
  const athletes = [{ id: 'o-1', name: 'Syntetisk a', user_id: 'u-1', status: 'active', snooze_until: null }]
  const context = { day: '2026-11-28', athletes, plans: { 'o-1': [] }, calendarReady: true, complete: true, logs: { usable: true, complete: true, rows: [] }, actions: [], idag: [] }
  assert.match(render(h(AthleteOverview, { context, sidstForklaring: sidstForklaring('foerste') })), /data-u11-sidst-forklaring/)
  assert.doesNotMatch(render(h(AthleteOverview, { context })), /data-u11-sidst-forklaring/)
})
