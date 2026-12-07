// Ordre 3086 (Marc 6. dec.: "effektivisere hvordan atleten bruger appen"): sættet står som klaret straks og
// gemmes i baggrunden. Næste sæt kan trykkes med det samme; sæt gemmes ét ad gangen i rækkefølge, og et sæt,
// der ikke bliver gemt, ruller tilbage sammen med de sæt, der ventede bag det.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionController } from './sessionModel.mjs'
import { mountSession } from './sessionView.mjs'
import { dom } from './a11y-dom.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve() }
// Værten svarer først, når prøven siger til; rækken lægges først ved et gemt svar.
function slowHost() {
  const f = quickSetFixture(), save = f.p.onLogSet, answers = []
  f.p.onLogSet = (...args) => new Promise(resolve => answers.push(phase => {
    if (phase === 'saved') save(...args); else f.calls.push({ set_number: args[1], failed: true })
    resolve({ phase })
  }))
  const c = createSessionController(() => f.p)
  c.start()
  const approve = () => { const s = c.state(); return c.approve(s.key, s.input, s.selection.stamp) }
  return { f, c, approve, answers }
}

test('et godkendt sæt står som klaret straks, og næste sæt kan godkendes, mens det gemmes', async () => {
  const { f, c, approve, answers } = slowHost()
  const first = approve()
  const s = c.state()
  assert.equal(s.key, 'quick-a_2'); assert.equal(s.phase, 'idle')
  assert.deepEqual(s.saving, ['quick-a_1'])
  // Kun bekræftede sæt tælles som bekræftet.
  assert.equal(s.done, 0)
  answers[0]('saved'); assert.equal(await first, true)
  assert.equal(c.state().done, 1); assert.deepEqual(c.state().saving, [])
  assert.deepEqual(f.calls.map(call => call.set_number), [1])
})

test('to hurtige tryk giver to rækker i rigtig rækkefølge, uden dubletter', async () => {
  const { f, c, approve, answers } = slowHost()
  const first = approve(), second = approve()
  assert.equal(c.state().key, 'quick-a_3')
  assert.deepEqual(c.state().saving, ['quick-a_1', 'quick-a_2'])
  // Sæt 2 sendes først, når sæt 1 er gemt.
  assert.equal(answers.length, 1)
  answers[0]('saved'); assert.equal(await first, true); await flush()
  assert.equal(answers.length, 2)
  answers[1]('saved'); assert.equal(await second, true)
  const rows = f.p.exerciseLogs.map(row => `${row.exercise_id}_${row.set_number}`)
  assert.deepEqual(rows, ['quick-a_1', 'quick-a_2'])
  assert.equal(new Set(rows).size, rows.length)
  assert.equal(c.state().key, 'quick-a_3'); assert.equal(c.state().done, 2)
})

test('en fejlet gemning ruller sættet tilbage med fejl og Prøv igen; ventende sæt sendes ikke', async () => {
  const { f, c, approve, answers } = slowHost()
  const first = approve(), second = approve()
  answers[0]('error'); assert.equal(await first, false); assert.equal(await second, false)
  const s = c.state()
  assert.equal(s.key, 'quick-a_1'); assert.equal(s.phase, 'error'); assert.deepEqual(s.saving, [])
  assert.equal(answers.length, 1); assert.deepEqual(f.p.exerciseLogs, [])
  // Prøv igen virker og giver netop én række pr. sæt.
  const retry = approve(); answers[1]('saved'); assert.equal(await retry, true)
  assert.equal(c.state().key, 'quick-a_2')
  assert.deepEqual(f.p.exerciseLogs.map(row => row.set_number), [1])
})

test('i visningen er Godkend åben straks, og en fejl viser Prøv igen ved det rigtige sæt', async () => {
  const f = quickSetFixture(), root = dom(), timers = new Set(), answers = []
  const clock = { Date: { now: () => 0 }, setInterval(fn) { timers.add(fn); return fn }, clearInterval(fn) { timers.delete(fn) } }
  f.p.onLogSet = () => new Promise(resolve => answers.push(resolve))
  const view = mountSession(root, () => f.p, { clock })
  try {
    view.controller.start()
    root.querySelector('form').dispatch('submit')
    const approve = root.querySelector('.approve')
    assert.equal(approve.disabled, false)
    assert.doesNotMatch(root.querySelector('[data-announce]').textContent, /Vent på svar/)
    assert.equal(view.controller.state().next.setNumber, 2)
    answers[0]({ phase: 'error' }); await flush()
    assert.equal(view.controller.state().next.setNumber, 1)
    assert.match(root.querySelector('[data-announce]').textContent, /ikke gemt.*Prøv igen/)
  } finally { view.dispose() }
})

test('lukkes eller nedlægges visningen, mens et sæt venter, sendes det stadig; ved planskift sendes det ikke', async () => {
  const { f, c, approve, answers } = slowHost()
  const first = approve(), second = approve()
  c.close()
  answers[0]('saved'); await first; await flush()
  assert.equal(answers.length, 2); answers[1]('saved'); assert.equal(await second, true)
  assert.deepEqual(f.p.exerciseLogs.map(row => row.set_number), [1, 2])
  // Faneskift nedlægger visningen: det godkendte, ventende sæt sendes alligevel, én gang.
  const g = slowHost(), one = g.approve(), two = g.approve()
  g.c.dispose(); g.answers[0]('saved'); await one; await flush()
  assert.equal(g.answers.length, 2); g.answers[1]('saved'); await two
  assert.deepEqual(g.f.p.exerciseLogs.map(row => row.set_number), [1, 2])
  // Planen ændres, før sæt 2 er sendt: intet sæt skrives på en gammel plan.
  const h = slowHost(), a = h.approve(), b = h.approve()
  h.f.exercise.reps = '6'; h.answers[0]('saved'); await a
  assert.equal(await b, false); assert.equal(h.answers.length, 1)
})
