// Ordre 4156: ugens check-in har smertested og kropsvægt. Vægten tager komma og punktum og afviser urimelige tal
// med en forståelig besked; smerte kan vælges og fjernes (stedet med); efter Send står en kvittering med det,
// coachen fik; en check-in sendt uden net sendes, når nettet kommer. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { draftKey, emptyDraft, loadDraft, parseWeight, saveDraft, validDraft, weightError } from './weeklyDraft.mjs'
import { loadSendStatus, rowFromDraft, saveSendStatus, sendOgHusk, sendWeekly } from './weeklySend.mjs'
import { createHost, descendants, memoryStorage, textContent } from './syntheticReact.mjs'

register('./syntheticReactLoader.mjs', import.meta.url)
const { default: WeeklyCheckIn } = await import('./WeeklyCheckIn.mjs')
const scope = { enabled: true, athleteId: 'synthetic-athlete-4156', weekStart: '2026-12-07', showHeading: false }
const node = (host, name) => descendants(host.tree).find(n => n.props.name === name)
const change = (host, name, value) => { node(host, name).props.onChange({ target: { value } }); host.render() }
const blur = (host, name) => { node(host, name).props.onBlur?.({}); host.render() }
const tap = (host, name, value) => {
  node(host, name).children.find(n => n.props['aria-label'].endsWith(` ${value}`)).props.onClick()
  host.render()
}
const status = host => textContent(descendants(host.tree).find(n => n.props.role === 'status'))
const alleTekster = host => textContent(host.tree)
const sendNow = async host => {
  await descendants(host.tree).find(n => n.type === 'form').props.onSubmit({ preventDefault() {} })
  host.render()
}

test('vægt: komma og punktum giver samme tal; tomt er gyldigt', () => {
  assert.equal(parseWeight('82,4'), 82.4)
  assert.equal(parseWeight('82.4'), 82.4)
  assert.equal(parseWeight(' 105 '), 105)
  assert.equal(parseWeight('64,25'), 64.25)
  assert.equal(parseWeight(''), null)
  assert.equal(weightError(''), null)
  for (const ok of ['82,4', '82.4', '30', '250', '99,9']) {
    assert.equal(weightError(ok), null, ok)
    assert.ok(validDraft({ ...emptyDraft(), weight: ok }), ok)
  }
})

test('vægt: urimelige tal og tekst afvises med en forståelig besked', () => {
  for (const bad of ['8,24', '850', '29,9', '250,1', '0', '-80']) {
    assert.match(weightError(bad), /mellem 30 og 250 kg/, bad)
    assert.equal(validDraft({ ...emptyDraft(), weight: bad }), false, bad)
  }
  for (const bad of ['abc', '82,4,1', '82..4', '8 2', '82,456']) {
    assert.match(weightError(bad), /Skriv vægten som et tal, fx 82,4/, bad)
    assert.equal(validDraft({ ...emptyDraft(), weight: bad }), false, bad)
  }
})

test('en gammel kladde uden de nye felter læses stadig', () => {
  const storage = memoryStorage()
  const key = draftKey(scope.athleteId, scope.weekStart)
  storage.setItem(key, JSON.stringify({ version: 1, draft: { sleep: '7', energy: '4', stress: '', pain: '2', comment: '' } }))
  const loaded = loadDraft(key, storage)
  assert.equal(loaded.status, 'saved')
  assert.deepEqual(loaded.draft, { ...emptyDraft(), sleep: '7', energy: '4', pain: '2' })
})

test('smertested vises først ved smerte og fjernes med smerten', () => {
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage() })
  assert.equal(node(host, 'painWhere'), undefined, 'intet stedfelt uden smerte')
  tap(host, 'pain', 6)
  change(host, 'painWhere', 'venstre knæ')
  assert.equal(node(host, 'painWhere').props.value, 'venstre knæ')
  tap(host, 'pain', 6)
  assert.equal(node(host, 'pain').props.value, '')
  assert.equal(node(host, 'painWhere'), undefined)
  tap(host, 'pain', 3)
  assert.equal(node(host, 'painWhere').props.value, '', 'stedet kommer ikke tilbage efter fjernet smerte')
  tap(host, 'pain', 0)
  assert.equal(node(host, 'painWhere'), undefined, '0 = ingen smerte, intet sted')
})

test('vægtfeltet viser beskeden efter feltet forlades og blokerer Send', async () => {
  let sendt = 0
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), send: async () => { sendt += 1; return { state: 'sent', sentAt: '2026-12-09T10:00:00Z' } } })
  const felt = node(host, 'weight')
  assert.equal(felt.props.inputMode, 'decimal')
  assert.equal(felt.props.type, 'text', 'type=text, så komma ikke tabes af browserens talfelt')
  change(host, 'weight', '8')
  assert.doesNotMatch(alleTekster(host), /mellem 30 og 250/, 'ingen fejl mens der tastes')
  blur(host, 'weight')
  assert.match(alleTekster(host), /Tjek vægten\. Den skal være mellem 30 og 250 kg/)
  assert.equal(node(host, 'weight').props['aria-invalid'], true)
  await sendNow(host)
  assert.equal(sendt, 0)
  assert.match(status(host), /Tjek vægten/)
  change(host, 'weight', '82,4')
  assert.doesNotMatch(alleTekster(host), /Tjek vægten/)
  await sendNow(host)
  assert.equal(sendt, 1)
})

test('kvittering efter Send viser det, coachen fik', async () => {
  let fik
  const host = createHost(WeeklyCheckIn, { ...scope, storage: memoryStorage(), send: async draft => { fik = draft; return { state: 'sent', sentAt: '2026-12-09T10:00:00Z' } } })
  tap(host, 'energy', 4)
  tap(host, 'pain', 6)
  change(host, 'painWhere', 'venstre knæ')
  change(host, 'weight', '82.4')
  change(host, 'comment', 'Syntetisk uge')
  await sendNow(host)
  assert.equal(fik.weight, '82.4')
  assert.match(status(host), /Sendt til din coach 9\. dec\./)
  const kvit = textContent(descendants(host.tree).find(n => n.props['data-checkin-kvittering'] !== undefined))
  assert.match(kvit, /Din coach har fået: energi 4\/5, smerte 6\/10 \(venstre knæ\), vægt 82,4 kg, kommentar/)
})

test('rækken: smertested står i kommentaren, vægt alene er ikke en tom uge', () => {
  const row = rowFromDraft('a', '2026-12-07', { ...emptyDraft(), pain: '6', painWhere: ' venstre knæ ', comment: 'Tung uge' })
  assert.equal(row.pain, 6)
  assert.equal(row.comment, 'Smerte: venstre knæ\nTung uge')
  assert.equal(rowFromDraft('a', '2026-12-07', { ...emptyDraft(), pain: '0', painWhere: 'knæ' }).comment, null, 'intet sted uden smerte')
  assert.equal(rowFromDraft('a', '2026-12-07', { ...emptyDraft(), weight: '82,4' }), null, 'ugerækken er tom')
})

// Syntetisk klient med de kald, sendWeekly bruger.
function fakeClient({ fail = false } = {}) {
  const tables = { weekly_checkin_v1: [], weight_logs: [] }
  const query = name => {
    const filters = []
    let op = 'select', payload = null
    const q = {
      select() { return q }, eq(col, val) { filters.push([col, val]); return q }, limit() { return q },
      update(p) { op = 'update'; payload = p; return q }, insert(p) { op = 'insert'; payload = p; return q },
      then(resolve, reject) {
        if (fail) return Promise.resolve({ data: null, error: { message: 'Failed to fetch' } }).then(resolve, reject)
        const match = r => filters.every(([c, v]) => r[c] === v)
        let data
        if (op === 'insert') { const row = { id: `id-${tables[name].length + 1}`, ...payload, sent_at: '2026-12-09T10:00:00Z' }; tables[name].push(row); data = [row] }
        else if (op === 'update') { data = tables[name].filter(match); data.forEach(r => Object.assign(r, payload, name === 'weekly_checkin_v1' ? { sent_at: '2026-12-09T10:00:00Z' } : {})) }
        else data = tables[name].filter(match)
        return Promise.resolve({ data, error: null }).then(resolve, reject)
      },
    }
    return q
  }
  return { tables, from: query }
}

test('Send skriver vægten i weight_logs på vejedagen og retter dagens række ved gensend', async () => {
  const client = fakeClient()
  const draft = { ...emptyDraft(), energy: '4', weight: '82,4', weightDay: '2026-12-08' }
  assert.equal((await sendWeekly({ client, athleteId: 'a', weekStart: '2026-12-07', draft })).state, 'sent')
  assert.deepEqual(client.tables.weight_logs.map(r => [r.athlete_id, r.weight, r.logged_at]), [['a', 82.4, '2026-12-08']])
  await sendWeekly({ client, athleteId: 'a', weekStart: '2026-12-07', draft: { ...draft, weight: '82.0' } })
  assert.deepEqual(client.tables.weight_logs.map(r => r.weight), [82], 'ingen ny række samme dag')
  assert.equal(client.tables.weekly_checkin_v1.length, 1)
  const kunVaegt = await sendWeekly({ client, athleteId: 'b', weekStart: '2026-12-07', draft: { ...emptyDraft(), weight: '70', weightDay: '2026-12-08' } })
  assert.equal(kunVaegt.state, 'sent', 'en check-in med kun vægt sendes')
  assert.equal(client.tables.weekly_checkin_v1.filter(r => r.athlete_id === 'b').length, 0)
})

test('uden net: kladden står som ventende og sendes, når nettet kommer', async () => {
  const storage = memoryStorage()
  const draft = { ...emptyDraft(), pain: '6', painWhere: 'venstre knæ', weight: '82,4', weightDay: '2026-12-08' }
  saveDraft(draftKey('a', '2026-12-07'), draft, storage)
  const offline = await sendOgHusk({ client: async () => fakeClient({ fail: true }), athleteId: 'a', weekStart: '2026-12-07', draft, storage })
  assert.equal(offline.state, 'error')
  assert.deepEqual(loadSendStatus('a', '2026-12-07', storage), { state: 'pending' })
  const client = fakeClient()
  const latest = () => loadDraft(draftKey('a', '2026-12-07'), storage).draft
  const online = await sendOgHusk({ client: async () => client, athleteId: 'a', weekStart: '2026-12-07', draft: latest, storage, onlyIfPending: true })
  assert.equal(online.state, 'sent')
  assert.equal(loadSendStatus('a', '2026-12-07', storage).state, 'sent')
  assert.equal(client.tables.weekly_checkin_v1[0].comment, 'Smerte: venstre knæ')
  assert.equal(client.tables.weight_logs[0].weight, 82.4)
  saveSendStatus('a', '2026-12-07', null, storage)
})

test('formen: fejlet Send siger at det sendes, når nettet er tilbage, og skifter til sendt, når det er sket', async () => {
  const storage = memoryStorage()
  const props = { ...scope, storage, send: async () => ({ state: 'error' }), sendStatus: { state: 'pending' } }
  const host = createHost(WeeklyCheckIn, props)
  tap(host, 'pain', 5)
  await sendNow(host)
  assert.match(status(host), /Ikke sendt endnu\. Dine svar er gemt på denne enhed, og Send prøves igen, når nettet er tilbage/)
  host.render({ ...props, sendStatus: { state: 'sent', at: '2026-12-09T10:00:00Z' } })
  assert.match(status(host), /Sendt til din coach 9\. dec\./)
})
