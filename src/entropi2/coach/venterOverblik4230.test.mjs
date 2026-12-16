// Ordre 4230: forsiden samler det, der venter på coachen (beskeder, videoer, check-in med smerte, kost og vægt i 4 dage).
// Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup as render } from 'react-dom/server'
import { productionFixture, day, athleteId } from './coachProductionFixture.mjs'
import { CoachView } from './CoachScreen.mjs'
import { venterKategorier, laesKostVaegtLog, stilleFra, stilleKostAtleter, VenterOverblik, STILLE_DAGE } from './venterOverblik4230.mjs'

const B = 'synthetic-b'
const msg = (id, created, sender = 'athlete') => ({ id, athlete_id: athleteId, sender_role: sender, read_by_coach: false, created_at: created, content: 'Syntetisk', track: 'besked' })
function props({ beskeder = [], videoer = [], checkin = null, stille = null, tab } = {}) {
  const p = productionFixture()
  p.athletes = [...p.athletes, { id: B, name: 'Syntetisk b' }]
  p.readContext.athleteIds = [athleteId, B]
  p.coachActionsStatus.activity.ids = [athleteId, B]
  p.calendarWeeks[B] = []
  p.coachMorningData.messages = { ...p.coachMorningData.messages, ids: [athleteId, B], rows: beskeder }
  p.coachMorningData.videos = { ...p.coachMorningData.videos, ids: [athleteId, B], rows: videoer }
  p.coachNutrition = { ...p.coachNutrition, athleteIds: [athleteId, B] }
  if (beskeder.length) {
    p.unreadByTrack = { [athleteId]: { besked: beskeder.length } }
    p.latestByTrack = { [athleteId]: { besked: beskeder.at(-1) } }
  }
  p.kostKlienter = new Map([[B, { sendtTil: '2026-11-02', kladde: false }]])
  return { ...p, ...(tab ? { tab } : {}), onFjern: () => {}, today: day, openProfile: () => {}, openCoachPriorityItem: () => {},
    ...(checkin ? { checkinSignaler: checkin } : {}), ...(stille ? { kostVaegtStille: stille } : {}) }
}
const video = { id: 'v1', athlete_id: athleteId, status: 'draft', source_mode: 'athlete_submission', created_at: `${day}T08:00:00Z` }

test('4230: tomme kategorier vises ikke, og uden noget venter står blokken ikke', () => {
  assert.deepEqual(venterKategorier({}), [])
  assert.equal(VenterOverblik({ kategorier: [] }), null)
  const html = render(h(CoachView, props()))
  assert.doesNotMatch(html, /data-coach-venter-overblik/)
})

test('4230: forsiden samler beskeder, video, check-in med smerte og kost uden log i 4 dage', () => {
  const stille = { day, ids: [B], harLog: new Set() }
  const html = render(h(CoachView, props({ beskeder: [msg('m1', `${day}T07:00:00Z`), msg('m2', `${day}T07:30:00Z`)], videoer: [video],
    checkin: { [B]: { week_start: '2026-10-26', sent_at: `${day}T06:00:00Z`, pain: 6 } }, stille })))
  assert.match(html, /data-coach-venter-overblik/)
  // Ordre 4276: beskederne har deres egen synlige række i listen og gentages ikke i overblikket; videoen står kun i Også-linjen.
  assert.doesNotMatch(html, /data-coach-venter="beskeder"/)
  assert.match(html, /data-coach-action=[^]*?2 ulæste beskeder/)
  assert.match(html, /data-coach-venter="videoer"[^]*?1 video til feedback/)
  assert.match(html, /data-coach-venter="smerte"[^]*?1 check-in med smerte[^]*?Syntetisk b[^]*?6\/10/)
  assert.match(html, /data-coach-venter="kost"[^]*?1 uden kost eller vægt i 4 dage[^]*?Syntetisk b/)
  // Overblikket står i Kræver dig i dag, før rækkerne.
  assert.ok(html.indexOf('Kræver dig i dag') < html.indexOf('data-coach-venter-overblik'))
  assert.ok(html.indexOf('data-coach-venter-overblik') < html.indexOf('data-coach-action='))
  // Indbakken har sin egen liste; overblikket står kun på forsiden.
  assert.doesNotMatch(render(h(CoachView, props({ beskeder: [msg('m1', `${day}T07:00:00Z`)], tab: 'inbox' }))), /data-coach-venter-overblik/)
})

test('4230: smerte under 5 og check-in uden tal giver ingen smertekategori', () => {
  const athletes = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]
  assert.deepEqual(venterKategorier({ athletes, checkinSignaler: { a: { pain: 4 }, b: { week_start: '2026-10-26' } } }), [])
  assert.equal(venterKategorier({ athletes, checkinSignaler: { a: { pain: 5 } } })[0].key, 'smerte')
  // Skjulte eller ukendte atleter tælles ikke.
  assert.deepEqual(venterKategorier({ athletes, checkinSignaler: { x: { pain: 9 } } }), [])
})

test('4230: kost gælder kun kostatleter, der er læst for i dag, og uden kost og vægt', () => {
  const athletes = [{ id: 'a', name: 'A', kostPakke: true }, { id: 'b', name: 'B', kostPakke: true }, { id: 'c', name: 'C' }]
  assert.deepEqual(stilleKostAtleter(athletes, { day, ids: ['a', 'b', 'c'], harLog: new Set(['a']) }, day).map(a => a.id), ['b'])
  assert.deepEqual(stilleKostAtleter(athletes, { day: '2026-11-02', ids: ['a', 'b'], harLog: new Set() }, day), [])
  assert.deepEqual(stilleKostAtleter(athletes, null, day), [])
  assert.deepEqual(stilleKostAtleter(athletes, { day, ids: ['a'], harLog: new Set() }, day).map(a => a.id), ['a'])
})

function fakeClient(tables, fejl = {}) {
  const calls = []
  return { calls, from: name => {
    const f = []
    const q = { select: cols => { calls.push([name, cols]); return q }, in: (k, v) => { f.push(r => v.includes(r[k])); return q },
      gte: (k, v) => { f.push(r => String(r[k]) >= v); return q },
      limit: async n => fejl[name] ? { data: null, error: { message: 'syntetisk' } } : { data: (tables[name] ?? []).filter(r => f.every(x => x(r))).slice(0, n), error: null } }
    return q
  } }
}

test('4230: læsningen finder kost eller vægt de seneste 4 kalenderdage, og fejl giver null', async () => {
  assert.equal(STILLE_DAGE, 4)
  assert.equal(stilleFra('2026-12-15'), '2026-12-12')
  const tables = {
    meal_logs: [{ athlete_id: 'a', date: '2026-12-12' }, { athlete_id: 'b', date: '2026-12-11' }],
    weight_logs: [{ athlete_id: 'c', logged_at: '2026-12-15' }, { athlete_id: 'd', logged_at: '2026-12-11' }],
  }
  const client = fakeClient(tables)
  const harLog = await laesKostVaegtLog(client, ['a', 'b', 'c', 'd'], '2026-12-15')
  assert.deepEqual([...harLog].sort(), ['a', 'c'])
  assert.deepEqual(client.calls.map(c => c[0]).sort(), ['meal_logs', 'weight_logs'])
  assert.equal(await laesKostVaegtLog(fakeClient(tables, { weight_logs: true }), ['a'], '2026-12-15'), null)
  assert.equal(await laesKostVaegtLog(null, ['a'], '2026-12-15'), null)
  assert.equal(await laesKostVaegtLog(client, [], '2026-12-15'), null)
  const fuld = { meal_logs: Array.from({ length: 1000 }, () => ({ athlete_id: 'a', date: '2026-12-13' })), weight_logs: [] }
  assert.equal(await laesKostVaegtLog(fakeClient(fuld), ['a'], '2026-12-15'), null)
})

// Finder elementer i et træ af createElement-elementer (uden at gengive funktionskomponenter).
function find(node, pred, out = []) {
  if (Array.isArray(node)) { node.forEach(n => find(n, pred, out)); return out }
  if (!node || typeof node !== 'object') return out
  if (pred(node)) out.push(node)
  find(node.props?.children, pred, out)
  return out
}

test('4230: hvert punkt er ét tryk fra handlingen', () => {
  const calls = []
  const p = props({ beskeder: [msg('m1', `${day}T07:00:00Z`)], videoer: [video],
    checkin: { [B]: { week_start: '2026-10-26', sent_at: `${day}T06:00:00Z`, pain: 7 } }, stille: { day, ids: [B], harLog: new Set() } })
  p.openProfile = (...a) => calls.push(['profil', a[0].id, a[1]])
  p.openCoachPriorityItem = (item, ret) => calls.push(['item', item.kind, ret])
  const overblik = find(CoachView(p), n => n.type === VenterOverblik)[0]
  assert.ok(overblik, 'overblikket står på forsiden')
  const knapper = find(VenterOverblik(overblik.props), n => n.type === 'button')
  // Ordre 4276: beskeden står som egen række i listen (ét tryk derfra), så overblikket har video, smerte og kost.
  assert.equal(knapper.length, 3)
  knapper.forEach(k => k.props.onClick())
  assert.deepEqual(calls, [['item', 'video', 'inbox'], ['profil', B, 'oversigt'], ['profil', B, 'kost']])
  for (const k of knapper) assert.ok(k.props.style.minHeight >= 44)
})
