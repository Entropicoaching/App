// Ordre 3645: atleten genåbner appen midt i passet på dårligt net. Sæt-loggen hentes stadig eller kunne
// ikke hentes, så listen er tom og passet viser sæt 1 som næste sæt. Godkendt sendte før sættet, og
// skriveren (insertSetLog med lookupFirst) fandt serverens række for sæt 1 og overskrev den med de nye tal.
// Nu venter Godkendt, til passet har set en gyldig læsning. Senere genhentninger (efter hvert gemt sæt)
// bremser ikke de hurtige tryk fra ordre 3086, for listen er da allerede kendt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSessionController } from './sessionModel.mjs'
import { quickSetFixture } from './sessionQuickSetFixture.mjs'

function host(flags) {
  const f = quickSetFixture()
  Object.assign(f.p, flags)
  const c = createSessionController(() => f.p)
  c.start()
  const approve = () => { const s = c.state(); return c.approve(s.key, s.input, s.selection.stamp) }
  return { f, c, approve }
}

test('sæt-loggen hentes stadig ved genåbning: Godkendt sender intet og siger hvorfor', async () => {
  const { f, c, approve } = host({ exerciseLogsLoading: true })
  assert.equal(c.state().key, 'quick-a_1')
  assert.equal(await approve(), false)
  assert.equal(f.calls.length, 0)
  assert.match(c.state().error, /hentes/)
})

test('sæt-loggen kunne ikke hentes: Godkendt sender intet, så serverens sæt 1 ikke overskrives', async () => {
  const { f, c, approve } = host({ exerciseLogsError: true })
  assert.equal(await approve(), false)
  assert.equal(f.calls.length, 0)
  assert.match(c.state().error, /kunne ikke hentes/)
})

test('når loggen er hentet, kan sættet godkendes, og en senere genhentning bremser ikke næste sæt', async () => {
  const { f, c, approve } = host({ exerciseLogsLoading: true })
  assert.equal(await approve(), false)
  f.p.exerciseLogsLoading = false
  c.state()
  assert.equal(await approve(), true)
  // Værten henter loggen igen efter hvert gemt sæt; den kendte liste står imens.
  f.p.exerciseLogsLoading = true
  assert.equal(c.state().key, 'quick-a_2')
  assert.equal(await approve(), true)
  // En fejlet genhentning efter en gyldig læsning beholder listen, så sæt 3 er stadig det rigtige.
  f.p.exerciseLogsLoading = false; f.p.exerciseLogsError = true
  assert.equal(c.state().key, 'quick-a_3')
  assert.equal(await approve(), true)
  assert.deepEqual(f.calls.map(call => call.set_number), [1, 2, 3])
})

test('et afvist Godkendt starter en ny læsning, så passet ikke står låst, hvis læsningen blev afvist', async () => {
  let retries = 0
  const { f, c, approve } = host({ exerciseLogsLoading: true, onRetryExerciseLogs: () => { retries++ } })
  assert.equal(await approve(), false)
  assert.equal(retries, 1)
  f.p.exerciseLogsLoading = false
  assert.equal(c.state().error, '')
  assert.equal(await approve(), true)
  assert.equal(retries, 1)
})
