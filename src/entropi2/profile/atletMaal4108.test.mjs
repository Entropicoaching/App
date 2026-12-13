// Ordre 4108: Mine mål og stævne i athlete_goals_v1, localStorage som reserve, lokale mål flyttes op én gang,
// og coachens atletside viser mål og stævne i én linje. Syntetiske id'er og en falsk klient.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createProfileGoals } from './profileGoalsController.mjs'
import { goalStorageKey, readRemoteGoals, syncProfileGoals, writeRemoteGoals } from './profileGoalsStore.mjs'
import { ProfileGoalsView } from './ProfileGoalsView.mjs'
import AtletMaalLinje, { atletMaalTekst } from '../coach/AtletMaalLinje4108.mjs'

const athlete = Object.freeze({ id: 'syn-atlet-4108', user_id: 'syn-bruger-4108', goal: null, weight_class: 83, competition_date: null })
const scope = Object.freeze({ enabled: true, athleteId: athlete.id, ownerId: athlete.user_id, athleteUserId: athlete.user_id })
const tick = () => new Promise(resolve => setTimeout(resolve, 0))

function fakeClient({ missing = false, rows = [] } = {}) {
  const calls = []
  const error = missing ? { code: '42P01', message: 'relation "public.athlete_goals_v1" does not exist' } : null
  return { calls, rows, from(table) {
    calls.push(['from', table])
    return {
      select(columns) { calls.push(['select', columns]); return this },
      eq(column, value) { calls.push(['eq', column, value]); this.filter = value; return this },
      limit() { return Promise.resolve(error ? { data: null, error } : { data: rows.filter(r => r.athlete_id === this.filter), error: null }) },
      upsert(row, options) {
        calls.push(['upsert', row, options])
        if (error) return Promise.resolve({ error })
        const at = rows.findIndex(r => r.athlete_id === row.athlete_id)
        if (at >= 0) rows[at] = row; else rows.push(row)
        return Promise.resolve({ error: null })
      },
    }
  } }
}
function memory(initial = {}) {
  const rows = new Map(Object.entries(initial))
  return { rows, storage: () => ({ getItem: key => rows.get(key) ?? null, setItem: (key, value) => rows.set(key, String(value)),
    removeItem: key => rows.delete(key) }) }
}
const localRecord = fields => JSON.stringify({ schema: 'entropi2-profile-goals/v1', fields })

test('4108: uden tabellen er alt som før; intet skrives og den lokale post bliver', async () => {
  const client = fakeClient({ missing: true })
  const key = goalStorageKey(scope)
  const { rows, storage } = memory({ [key]: localRecord({ goal: 'cut' }) })
  assert.deepEqual(await readRemoteGoals(client, athlete.id), { state: 'missing', fields: null })
  assert.equal(await syncProfileGoals({ client, scope, athlete, storage }), null)
  assert.equal(rows.has(key), true)
  assert.equal(client.calls.some(([kind]) => kind === 'upsert'), false)
  assert.deepEqual(await writeRemoteGoals(client, athlete.id, { goal: 'cut' }), { state: 'missing' })
})

test('4108: lokale mål flyttes op én gang, og den lokale post fjernes først efter skrivningen', async () => {
  const client = fakeClient()
  const key = goalStorageKey(scope)
  const { rows, storage } = memory({ [key]: localRecord({ goal: 'cut', competition_date: '2027-03-14' }) })
  const first = await syncProfileGoals({ client, scope, athlete, storage })
  assert.deepEqual(first, { values: { goal: 'cut', weight_class: 83, competition_date: '2027-03-14', target_weight: null }, moved: true })
  assert.equal(rows.has(key), false)
  assert.equal(client.rows.length, 1)
  assert.equal(client.rows[0].athlete_id, athlete.id)
  const second = await syncProfileGoals({ client, scope, athlete, storage })
  assert.equal(second.moved, false)
  assert.equal(client.calls.filter(([kind]) => kind === 'upsert').length, 1, 'kun én flytning')
})

test('4108: controlleren læser tabellen, gemmer i den og siger at coachen kan se målene', async () => {
  const client = fakeClient({ rows: [{ athlete_id: athlete.id, goal: 'bulk', weight_class: '93', competition_date: '2027-05-01', target_weight: null }] })
  const { rows, storage } = memory()
  const controller = createProfileGoals({ enabled: true, athlete, getScope: () => scope, storage, goalsClient: client })
  assert.equal(controller.load(), true)
  assert.equal(controller.snapshot().phase, 'loading')
  await tick(); await tick()
  const ready = controller.snapshot()
  assert.equal(ready.phase, 'ready')
  assert.equal(ready.remote, true)
  assert.deepEqual(ready.values, { goal: 'bulk', weight_class: 93, competition_date: '2027-05-01', target_weight: null })
  controller.change('competition_date', '2027-06-07')
  assert.equal(await controller.save(), true)
  assert.equal(client.rows[0].competition_date, '2027-06-07')
  assert.equal(controller.snapshot().message, 'Gemt. Din coach kan se dine mål.')
  assert.equal(rows.size, 0, 'intet på telefonen, når tabellen findes')
  const html = renderToStaticMarkup(h(ProfileGoalsView, { state: controller.snapshot(), onChange() {}, onSave() {}, onReset() {}, onRetry() {} }))
  assert.match(html, /Dine mål gemmes i appen, så din coach kan se dem\./)
  assert.doesNotMatch(html, /kun på denne enhed/)
})

test('4108: uden tabellen gemmer controlleren lokalt som før', async () => {
  const client = fakeClient({ missing: true })
  const { rows, storage } = memory()
  const controller = createProfileGoals({ enabled: true, athlete, getScope: () => scope, storage, goalsClient: client })
  controller.load(); await tick(); await tick()
  assert.equal(controller.snapshot().remote, false)
  controller.change('goal', 'cut')
  assert.equal(await controller.save(), true)
  assert.equal(rows.size, 1)
  assert.equal(controller.snapshot().message, 'Gemt på denne enhed; din coach ser det ikke endnu')
})

test('4108: coachens linje viser mål og stævne, og intet uden data', async () => {
  assert.equal(atletMaalTekst({ goal: 'cut', weight_class: 83, competition_date: '2027-03-14', target_weight: null }), 'Atletens mål: Vægttab · stævne 14.03.2027')
  assert.equal(atletMaalTekst({ goal: null, weight_class: null, competition_date: '2027-03-14', target_weight: null }), 'Atletens mål: stævne 14.03.2027')
  assert.equal(atletMaalTekst({ goal: null, weight_class: 83, competition_date: null, target_weight: 80 }), null)
  assert.equal(atletMaalTekst(null), null)
  assert.equal(renderToStaticMarkup(h(AtletMaalLinje, { client: fakeClient(), athleteId: athlete.id })), '')
  const rows = [{ athlete_id: athlete.id, goal: 'cut', competition_date: '2027-03-14' }]
  assert.deepEqual((await readRemoteGoals(fakeClient({ rows }), athlete.id)).fields,
    { goal: 'cut', weight_class: null, competition_date: '2027-03-14', target_weight: null })
  assert.equal((await readRemoteGoals(fakeClient({ rows }), 'anden-atlet')).fields, null)
})
