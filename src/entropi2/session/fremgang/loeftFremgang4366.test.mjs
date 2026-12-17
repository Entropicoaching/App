// Ordre 4366: fra øvelsen i passet ét tryk til løftets fremgang (top set kg × reps @ RPE og e1RM pr. uge,
// nyeste øverst), ét tryk tilbage. Samme e1RM (Epley) og samme data som folden 4228. Kun syntetiske data.
import '../sessionSaveRegister.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mountSession } from '../sessionView.mjs'
import { dom } from '../a11y-dom.mjs'
import { hovedloeftUger, ugeLinje } from './topSetFremgang.mjs'

const NOW = Date.parse('2026-12-15T12:00:00Z')
const log = (name, weight, reps, logged_at, extra = {}) => ({ weight, reps_completed: reps, logged_at, skipped: false, exercises: { name }, ...extra })
const vent = (ms = 5) => new Promise(r => setTimeout(r, ms))

test('4366: top sættets RPE følger med ugen og står i linjen; uden RPE som før', () => {
  const rows = [
    log('Squat', 150, 3, '2026-12-14T17:00:00Z', { rpe_actual: 8.5 }),
    log('Squat', 127.5, 5, '2026-12-14T17:10:00Z', { rpe_actual: 7 }),
    log('Squat', 145, 3, '2026-12-08T17:00:00Z'),
    log('Bænkpres', 100, 3, '2026-12-10T17:00:00Z', { rpe_actual: '8' }),
    log('Dødløft', 180, 2, '2026-12-10T17:00:00Z', { rpe_actual: 0 })
  ]
  const [squat, baenk, doed] = hovedloeftUger(rows, { now: NOW })
  assert.deepEqual(squat.uger[0], { uge: '2026-W51', weight: 150, reps: 3, rpe: 8.5, e1rm: 165 })
  assert.equal(ugeLinje(squat.uger[0]), '150 kg × 3 @ RPE 8,5 · e1RM 165 kg')
  assert.equal(ugeLinje(squat.uger[1]), '145 kg × 3 · e1RM 160 kg')
  assert.equal(ugeLinje(baenk.uger[0]), '100 kg × 3 @ RPE 8 · e1RM 110 kg')
  assert.equal(ugeLinje(doed.uger[0]), '180 kg × 2 · e1RM 192 kg', 'RPE 0 er ikke en logget RPE')
})

function setup(t, exercises, read) {
  const week = { id: 'week', athlete_id: 'synthetic-a', sessions: [{ id: 'session', exercises }] }
  const p = { enabled: true, athleteId: 'synthetic-a', currentWeek: week, allWeeks: [week], exerciseLogs: [], logInputs: {},
    pendingSyncKeys: [], setConfirm: {}, parsePlannedRpe: () => null, readHovedloeftFremgang: read }
  const root = dom(), noop = () => {}
  const view = mountSession(root, () => p, { clock: { Date: { now: () => NOW }, setInterval: () => 1, clearInterval: noop } })
  t.after(() => view.dispose())
  view.controller.start()
  const q = sel => { view.update(); return root.querySelector(sel) }
  return { root, p, view, q }
}

test('4366: knappen ved et hovedløft viser kun dette løfts uger og lukker med ét tryk', async t => {
  let kald = 0
  const rows = [log('Squat', 150, 3, '2026-12-14T17:00:00Z', { rpe_actual: 8 }), log('Squat', 145, 3, '2026-12-08T17:00:00Z', { rpe_actual: 8 }),
    log('Bænkpres', 100, 3, '2026-12-10T17:00:00Z', { rpe_actual: 8 })]
  const f = setup(t, [{ id: 'sq', name: 'Squat', sets: 3, reps: '3', intensity: 'RPE 8', recommended_weight: 150 }], async () => { kald++; return rows })
  const knap = f.q('[data-loeft-fremgang-knap]')
  assert.ok(knap, 'knappen står ved squat')
  assert.equal(knap.getAttribute('data-loeft-fremgang-knap'), 'squat')
  assert.equal(knap.getAttribute('aria-expanded'), 'false')
  assert.match(knap.getAttribute('aria-label'), /Fremgang i Squat/)
  const kids = [...knap.parentElement.children]
  assert.equal(kids[kids.indexOf(knap) + 1].tagName.toLowerCase(), 'h1', 'knappen står i overskriftens linje')
  assert.equal(f.q('[data-loeft-fremgang]'), null, 'lukket fra start; intet hentes før tryk')
  assert.equal(kald, 0)
  f.q('[data-loeft-fremgang-knap]').click()
  for (let i = 0; i < 100 && !f.q('[data-loeft-fremgang] li'); i++) await vent()
  const panel = f.q('[data-loeft-fremgang]')
  assert.equal(panel.getAttribute('data-loeft-fremgang'), 'squat')
  assert.deepEqual(panel.querySelectorAll('li').map(li => li.textContent), ['Uge 51 150 kg × 3 @ RPE 8 · e1RM 165 kg', 'Uge 50 145 kg × 3 @ RPE 8 · e1RM 160 kg'])
  assert.equal(f.root.querySelectorAll('[data-loeft-fremgang]').length, 1, 'kun det aktuelle løft')
  assert.equal(f.q('[data-loeft-fremgang-knap]').getAttribute('aria-expanded'), 'true')
  assert.equal(f.q('[data-loeft-fremgang-knap]').textContent, 'Tilbage', 'åben står Tilbage samme sted')
  const h1 = f.root.querySelector('h1'), all = [...h1.parentElement.children]
  assert.equal(all.indexOf(f.root.querySelector('[data-loeft-fremgang]')), all.indexOf(h1) + 1, 'fremgangen står lige under overskriften')
  f.q('[data-loeft-fremgang-tilbage]').click()
  assert.equal(f.q('[data-loeft-fremgang]'), null, 'ét tryk tilbage')
  f.q('[data-loeft-fremgang-knap]').click()
  assert.ok(f.q('[data-loeft-fremgang] li'), 'åbner igen uden ny hentning')
  assert.equal(kald, 1)
})

test('4366: ingen knap ved andre øvelser end hovedløft eller uden data-læser', t => {
  const f = setup(t, [{ id: 'row', name: 'Stangroning', sets: 3, reps: '8', intensity: null, recommended_weight: 60 }], async () => [])
  assert.equal(f.q('[data-loeft-fremgang-knap]'), null)
  const g = setup(t, [{ id: 'sq', name: 'Squat', sets: 3, reps: '3', intensity: null, recommended_weight: 150 }], undefined)
  assert.equal(g.q('[data-loeft-fremgang-knap]'), null)
})

test('4366: uden tunge sæt i løftet står det i ord, ikke et tal', async t => {
  const f = setup(t, [{ id: 'dl', name: 'Dødløft', sets: 2, reps: '2', intensity: null, recommended_weight: 180 }],
    async () => [log('Squat', 150, 3, '2026-12-14T17:00:00Z')])
  f.q('[data-loeft-fremgang-knap]').click()
  for (let i = 0; i < 100 && /Henter/.test(f.q('[data-loeft-fremgang]')?.textContent || 'Henter'); i++) await vent()
  assert.match(f.q('[data-loeft-fremgang]').textContent, /Ingen tunge sæt i dødløft endnu/)
  assert.equal(f.q('[data-loeft-fremgang] li'), null)
})
