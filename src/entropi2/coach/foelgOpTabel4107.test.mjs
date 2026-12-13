// Ordre 4107: Følg op og Siden sidst i coach_foelg_op_v1, så to enheder (mobil og pc) viser det samme.
// Uden tabellen er alt som før (kun browseren). Kun syntetiske data; tabellen er en lille fælles hukommelse.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { synkFoelgOp, gemFoelgOpDb, foelgOpNote, FOELG_OP_TABEL } from './foelgOp.mjs'
import { aabningMedTabel, nulstilAabninger, indlaesSidst, sidstForklaring } from './sidenSidst.mjs'
import { saveFollowUp, loadFollowUps } from '../../dashboard/coachFollowUp.mjs'

const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
const coach = 'syn-coach-4107'
const athletes = ['syn-a', 'syn-b', 'syn-c'].map(id => ({ id, name: `Syntetisk ${id}` }))

// Fælles tabel for alle klienter. table=false: tabellen findes ikke (som før migrationen).
function db({ table = true } = {}) {
  const rows = []
  const calls = []
  const client = { from(name) {
    const f = []
    let action = { kind: 'select' }
    const run = async () => {
      calls.push([name, action.kind])
      if (!table || name !== FOELG_OP_TABEL) return { data: null, error: { code: '42P01', message: `relation "public.${name}" does not exist` } }
      if (action.kind === 'select') return { data: rows.filter(r => f.every(x => x(r))).map(r => ({ ...r, vaerdi: JSON.parse(JSON.stringify(r.vaerdi)) })), error: null }
      if (action.kind === 'delete') { for (let i = rows.length - 1; i >= 0; i--) if (f.every(x => x(rows[i]))) rows.splice(i, 1); return { data: null, error: null } }
      const keys = action.opts.onConflict.split(',')
      for (const item of [action.row].flat()) {
        const old = rows.find(r => keys.every(k => r[k] === item[k]))
        if (old) Object.assign(old, item); else rows.push({ ...item })
      }
      return { data: null, error: null }
    }
    const q = {
      select() { return q }, eq(k, v) { f.push(r => r[k] === v); return q },
      delete() { action = { kind: 'delete' }; return q },
      upsert(row, opts) { action = { kind: 'upsert', row, opts }; return q },
      then(ok, fail) { return run().then(ok, fail) },
    }
    return q
  } }
  return { rows, calls, client }
}

test('to enheder ser samme Følg op: sat på mobil, ses og fjernes på pc', async () => {
  const { client, rows } = db()
  const mobil = memory(), pc = memory()
  assert.deepEqual({ ...await synkFoelgOp({ client, coachId: coach, storage: mobil }) }, {})
  // Mobilen sætter Følg op (browseren som cache, tabellen som sandhed).
  assert.equal(saveFollowUp({ storage: mobil, coachId: coach, athletes, athleteId: 'syn-b', note: 'Ring om knæet' }).error, '')
  assert.equal(await gemFoelgOpDb(client, coach, 'syn-b', 'Ring om knæet'), true)
  // PC'en har aldrig set noten lokalt, men læser den fra tabellen og gemmer den som cache.
  const paaPc = await synkFoelgOp({ client, coachId: coach, storage: pc })
  assert.equal(foelgOpNote({ marks: paaPc }, 'syn-b'), 'Følg op: Ring om knæet')
  assert.equal(foelgOpNote(loadFollowUps(pc, coach), 'syn-b'), 'Følg op: Ring om knæet')
  // PC'en fjerner den; mobilen ser det ved næste åbning, selv om dens browser stadig husker den.
  assert.equal(await gemFoelgOpDb(client, coach, 'syn-b', '', true), true)
  assert.equal(rows.length, 0)
  const paaMobil = await synkFoelgOp({ client, coachId: coach, storage: mobil })
  assert.equal(foelgOpNote({ marks: paaMobil }, 'syn-b'), null)
  assert.equal(foelgOpNote(loadFollowUps(mobil, coach), 'syn-b'), null)
})

test('første gang tabellen findes, flyttes browserens Følg op op én gang og ikke igen', async () => {
  const { client, rows } = db()
  const mobil = memory()
  saveFollowUp({ storage: mobil, coachId: coach, athletes, athleteId: 'syn-a', note: 'Lokal note' })
  saveFollowUp({ storage: mobil, coachId: coach, athletes, athleteId: 'syn-c', note: '' })
  const marks = await synkFoelgOp({ client, coachId: coach, storage: mobil })
  assert.deepEqual({ ...marks }, { 'syn-a': 'Lokal note', 'syn-c': '' })
  assert.deepEqual(rows.map(r => [r.coach_id, r.art, r.noegle, r.vaerdi.note]).sort(), [[coach, 'foelg_op', 'syn-a', 'Lokal note'], [coach, 'foelg_op', 'syn-c', '']])
  // Fjernet på en anden enhed: kommer ikke tilbage fra denne browser.
  await gemFoelgOpDb(client, coach, 'syn-a', '', true)
  assert.deepEqual(Object.keys(await synkFoelgOp({ client, coachId: coach, storage: mobil })), ['syn-c'])
})

test('to enheder tæller Siden sidst fra samme besøg ("set til" i tabellen)', async () => {
  const { client, rows } = db()
  const mobil = memory(), pc = memory()
  nulstilAabninger()
  const a = await aabningMedTabel(client, coach, '2026-12-12T08:00:00.000Z', mobil)
  assert.deepEqual(a, { since: null, mode: 'foerste', tabel: true })
  assert.equal(rows[0].vaerdi.seenAt, '2026-12-12T08:00:00.000Z')
  // Ny åbning på pc'en dagen efter: tæller fra mobilens besøg, ikke "første gang".
  nulstilAabninger()
  const b = await aabningMedTabel(client, coach, '2026-12-13T08:00:00.000Z', pc)
  assert.deepEqual(b, { since: '2026-12-12T08:00:00.000Z', mode: 'siden', tabel: true })
  assert.equal(indlaesSidst(coach, pc).seenAt, '2026-12-13T08:00:00.000Z', 'browseren er cache')
  // Mobilen inden for 30 minutter efter pc'en: genåbnet, og teksten siger, at det huskes på alle enheder.
  nulstilAabninger()
  const c = await aabningMedTabel(client, coach, '2026-12-13T08:10:00.000Z', mobil)
  assert.deepEqual(c, { since: '2026-12-12T08:00:00.000Z', mode: 'genaabnet', tabel: true })
  assert.match(sidstForklaring(c.mode, c.tabel), /alle dine enheder/)
  assert.equal(rows.length, 1)
  // Samme åbning spørger ikke tabellen igen.
  const igen = await aabningMedTabel(client, coach, '2026-12-13T08:11:00.000Z', mobil)
  assert.equal(igen, c)
})

test('første gang tabellen findes, bruges browserens "set til" og flyttes op', async () => {
  const { client, rows } = db()
  const pc = memory()
  pc.setItem(`entropi2:coach-sidst:${coach}`, JSON.stringify({ since: '2026-12-10T08:00:00.000Z', seenAt: '2026-12-11T08:00:00.000Z' }))
  nulstilAabninger()
  const a = await aabningMedTabel(client, coach, '2026-12-13T08:00:00.000Z', pc)
  assert.deepEqual(a, { since: '2026-12-11T08:00:00.000Z', mode: 'siden', tabel: true })
  assert.deepEqual(rows[0].vaerdi, { since: '2026-12-11T08:00:00.000Z', seenAt: '2026-12-13T08:00:00.000Z' })
})

test('uden tabel: Følg op og Siden sidst opfører sig som i dag, kun i browseren', async () => {
  const { client, calls } = db({ table: false })
  const mobil = memory(), pc = memory()
  saveFollowUp({ storage: mobil, coachId: coach, athletes, athleteId: 'syn-a', note: 'Kun her' })
  const foer = mobil.getItem(`hara:coach-follow-up:v1:${coach}`)
  assert.equal(await synkFoelgOp({ client, coachId: coach, storage: mobil }), null)
  assert.equal(mobil.getItem(`hara:coach-follow-up:v1:${coach}`), foer)
  assert.equal(mobil.getItem(`entropi2:coach-foelg-op-flyttet:${coach}`), null, 'intet flyttemærke uden tabel')
  assert.equal(foelgOpNote(loadFollowUps(mobil, coach), 'syn-a'), 'Følg op: Kun her')
  assert.equal(foelgOpNote(loadFollowUps(pc, coach), 'syn-a'), null)
  nulstilAabninger()
  const a = await aabningMedTabel(client, coach, '2026-12-12T08:00:00.000Z', mobil)
  assert.deepEqual(a, { since: null, mode: 'foerste' })
  assert.match(sidstForklaring('genaabnet'), /kun i denne browser/)
  nulstilAabninger()
  const b = await aabningMedTabel(client, coach, '2026-12-13T08:00:00.000Z', pc)
  assert.equal(b.mode, 'foerste', 'pc har sit eget tidspunkt uden tabel')
  assert.ok(calls.every(([, kind]) => kind === 'select'), 'uden tabel skrives intet')
})

test('CoachScreen giver coachens klient til Følg op; uden klient røres ingen tabel', async () => {
  const src = readFileSync(new URL('./CoachScreen.mjs', import.meta.url), 'utf8')
  assert.match(src, /useFoelgOp\(\{ coachId, client: props\.notesClient/)
  assert.equal(await synkFoelgOp({ client: null, coachId: coach, storage: memory() }), null)
})
