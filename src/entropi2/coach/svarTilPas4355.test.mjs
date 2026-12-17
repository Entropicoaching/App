// Ordre 4355: "Se ved passet" læser atletens svar, så coachens tal falder med 1 (og står sådan efter genindlæsning).
import test from 'node:test'
import assert from 'node:assert/strict'
import { seVedPasset, pasMaalILog, glemPasMaal } from './svarTilPas4342.mjs'
import { markerBeskederLaestMedId } from './fortrydFjern4104.mjs'

const SVAR = 'Svar på feedback til passet 4. mar 2025 (Dag 3): Knæet holdt.'
const row = { key: 'message-a-besked', athlete: { id: 'a', name: 'Testatlet' }, item: { kind: 'message', track: 'besked', detail: SVAR, count: 1 } }

// Lille klient: messages med select/update og eq/or-filtre som PostgREST.
function klient(rows) {
  const from = () => {
    const filtre = []
    let opdatering = null
    const q = {
      select() { return q }, update(v) { opdatering = v; return q },
      eq(k, v) { filtre.push(r => r[k] === v); return q },
      or() { filtre.push(r => r.category === 'besked' || r.category == null); return q },
      then(ok, nej) {
        const ramt = rows.filter(r => filtre.every(f => f(r)))
        if (opdatering) ramt.forEach(r => Object.assign(r, opdatering))
        return Promise.resolve({ data: ramt.map(r => ({ id: r.id })), error: null }).then(ok, nej)
      },
    }
    return q
  }
  return { from }
}

test('4355: Se ved passet markerer svaret læst i sporet, skjuler rækken og åbner Log ved passet', async () => {
  const rows = [
    { id: 1, athlete_id: 'a', sender_role: 'athlete', category: 'besked', read_by_coach: false },
    { id: 2, athlete_id: 'a', sender_role: 'athlete', category: 'teknik', read_by_coach: false },
    { id: 3, athlete_id: 'b', sender_role: 'athlete', category: 'besked', read_by_coach: false },
  ]
  const client = klient(rows)
  const kald = []
  const ok = await seVedPasset({ row, openProfile: (a, tab, fra) => kald.push(['aabn', a.id, tab, fra]), onLaest: r => kald.push(['laest', r.key]),
    markerLaest: (id, track) => markerBeskederLaestMedId(client, id, track) })
  assert.equal(ok, true)
  assert.deepEqual(rows.map(r => r.read_by_coach), [true, false, false], 'kun atletens besked-spor er læst')
  assert.deepEqual(kald, [['laest', 'message-a-besked'], ['aabn', 'a', 'log', 'inbox']])
  assert.ok(pasMaalILog('a', []), 'målet ved passet er sat')
  glemPasMaal()
})

test('4355: Se ved passet gør intet for andet end et svar på feedback', async () => {
  const kald = []
  const ok = await seVedPasset({ row: { ...row, item: { ...row.item, detail: 'Hej' } }, openProfile: () => kald.push('aabn'), onLaest: () => kald.push('laest'),
    markerLaest: () => kald.push('marker') })
  assert.equal(ok, false)
  assert.deepEqual(kald, [])
})

test('4355: fejler skrivningen, åbnes Log stadig', async () => {
  const kald = []
  const ok = await seVedPasset({ row, openProfile: () => kald.push('aabn'), markerLaest: () => { throw new Error('net') } })
  assert.equal(ok, false)
  assert.deepEqual(kald, ['aabn'])
  glemPasMaal()
})
