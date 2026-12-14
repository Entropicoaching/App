// Ordre 4199: check-in hele vejen på Hjem. Et sendt check-in melder et varigt signal (ingen toast), som HomeSession
// lytter på: påmindelsen går væk, og vejningen fra check-in står i Hjems vægt og i kortet "Seneste vægte".
// Coachen ser smerte som eget mærke med stedet. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { emptyDraft } from './weeklyDraft.mjs'
import { loadSendStatus, sendOgHusk } from './weeklySend.mjs'
import { glemCheckinSignal, lytCheckinSendt, medCheckinVaegt } from './checkinSendtSignal.mjs'
import { memoryStorage } from './syntheticReact.mjs'
import { smerteMaerke } from './CoachWeeklyCheckin.mjs'
import SenesteVaegte, { senesteVaegte } from '../home/SenesteVaegte.mjs'

const A = 'synthetic-athlete-4199'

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
        else if (op === 'update') { data = tables[name].filter(match); data.forEach(r => Object.assign(r, payload)) }
        else data = tables[name].filter(match)
        return Promise.resolve({ data, error: null }).then(resolve, reject)
      },
    }
    return q
  }
  return { tables, from: query }
}

test('sendt check-in melder signalet med vejedag og vægt; fejlet Send melder intet', async () => {
  glemCheckinSignal()
  const signaler = []
  const afmeld = lytCheckinSendt(signal => signaler.push(signal))
  const storage = memoryStorage()
  const draft = { ...emptyDraft(), pain: '6', painWhere: 'venstre knæ', weight: '82,4', weightDay: '2026-12-08' }
  await sendOgHusk({ client: async () => fakeClient({ fail: true }), athleteId: A, weekStart: '2026-12-07', draft, storage })
  assert.equal(signaler.length, 0, 'intet signal uden net')
  await sendOgHusk({ client: async () => fakeClient(), athleteId: A, weekStart: '2026-12-07', draft, storage, onlyIfPending: true })
  assert.equal(loadSendStatus(A, '2026-12-07', storage).state, 'sent')
  assert.equal(signaler.length, 1)
  assert.equal(signaler[0].athleteId, A)
  assert.equal(signaler[0].weekStart, '2026-12-07')
  assert.deepEqual({ day: signaler[0].vejning.logged_at, kg: signaler[0].vejning.weight }, { day: '2026-12-08', kg: 82.4 })
  afmeld()
})

test('Hjems vægtliste får check-in-vejningen, til værten har en ny liste', async () => {
  glemCheckinSignal()
  const vaert = [{ athlete_id: A, logged_at: '2026-12-07', weight: 83.1 }, { athlete_id: A, logged_at: '2026-12-08', weight: 83.0 }]
  await sendOgHusk({ client: async () => fakeClient(), athleteId: A, weekStart: '2026-12-07', storage: memoryStorage(),
    draft: { ...emptyDraft(), weight: '82,4', weightDay: '2026-12-08' } })
  const med = medCheckinVaegt(vaert, A, vaert)
  assert.deepEqual(med.map(r => [r.logged_at, r.weight]).sort(), [['2026-12-07', 83.1], ['2026-12-08', 82.4]], 'dagens gamle tal erstattes')
  const ny = [...vaert]
  assert.equal(medCheckinVaegt(ny, A, vaert), ny, 'værtens nyere liste er sandheden')
  assert.equal(medCheckinVaegt(vaert, 'en-anden', vaert), vaert, 'kun atletens egen vejning')
})

test('Seneste vægte: nyeste først, én pr. dag, højst tre, ikke fremtid; tomt giver intet kort', () => {
  const rows = [
    { athlete_id: A, logged_at: '2026-12-10', weight: 83.2 }, { athlete_id: A, logged_at: '2026-12-14', weight: 82.4 },
    { athlete_id: A, logged_at: '2026-12-12', weight: '83,1' }, { athlete_id: A, logged_at: '2026-12-01', weight: 84 },
    { athlete_id: 'en-anden', logged_at: '2026-12-13', weight: 99 }, { athlete_id: A, logged_at: '2026-12-20', weight: 80 }]
  assert.deepEqual(senesteVaegte(rows, A, '2026-12-14').map(r => `${r.text} ${r.when}`), ['82,4 kg i dag', '83,1 kg 12. dec.', '83,2 kg 10. dec.'])
  const html = renderToStaticMarkup(createElement(SenesteVaegte, { weightLogs: rows, athleteId: A, today: '2026-12-14' }))
  assert.match(html, /data-hjem-seneste-vaegte/)
  assert.match(html, /82,4 kg i dag · 83,1 kg 12\. dec\. · 83,2 kg 10\. dec\./)
  assert.equal(renderToStaticMarkup(createElement(SenesteVaegte, { weightLogs: [], athleteId: A, today: '2026-12-14' })), '')
})

test('coachen: smerte står som mærke med sted, fra 7/10 som høj; ingen smerte giver intet mærke', () => {
  assert.deepEqual(smerteMaerke({ pain: 6, comment: 'Smerte: venstre knæ\nKnæet drillede.' }), { tekst: 'Smerte 6/10 · venstre knæ', hoej: false })
  assert.deepEqual(smerteMaerke({ pain: 8, comment: null }), { tekst: 'Smerte 8/10', hoej: true })
  assert.equal(smerteMaerke({ pain: 0, comment: 'Smerte: knæ' }), null)
  assert.equal(smerteMaerke({ pain: null }), null)
})
