// Ordre 3574: kastet fejl i hentningen af listerne efter et gemt resultat må ikke se ud som en afbrudt
// gemning. Beskeden siger, at resultatet er gemt og at listen hentes igen. Syntetiske id'er og tal.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

const FAKE = 'data:text/javascript,export const supabase = { from: (...a) => globalThis.__fake3574.from(...a) }'
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier)) return { url: FAKE, shortCircuit: true }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { lavAtletHandlinger } = await import('./atletHandlinger.js')

const ATHLETE = '35740000-0000-4000-8000-000000000001'
const DAY = '2026-12-12'
const FEJL = { code: '500', message: 'synthetic' }

function fakeClient(svar = {}) {
  const brugt = {}
  globalThis.__fake3574 = { from(table) {
    const call = { op: 'select' }
    const chain = {
      select() { return chain },
      insert() { call.op = 'insert'; return chain },
      update() { call.op = 'update'; return chain },
      eq() { return chain }, in() { return chain }, limit() { return chain }, single() { return chain },
      then(resolve, reject) {
        const key = `${table}:${call.op}`
        const liste = svar[key] || [{ data: call.op === 'select' ? [] : null, error: null }]
        const i = brugt[key] = (brugt[key] ?? -1) + 1
        return Promise.resolve(liste[Math.min(i, liste.length - 1)]).then(resolve, reject)
      },
    }
    return chain
  } }
}

function handlers(fetchMeetResults, fetchAthletePRs = async () => {}) {
  const log = { flash: [], saving: [], form: [] }
  const h = lavAtletHandlinger({
    meetResultForm: { meet_date: DAY, contest: { squat: true, bench: true, deadlift: true },
      squat: '205', bench: '120', deadlift: '220', bodyweight: '', notes: '',
      setOffseason: false, clearDate: false, newDate: '', savePR: false },
    selectedAthlete: { id: ATHLETE, status: 'peaking', squat: 300, bench: 300, deadlift: 300 },
    setSaving: v => log.saving.push(v), setSelectedAthlete() {}, setAthletes() {},
    setMeetResultForm: v => log.form.push(v),
    fetchMeetResults, fetchAthletePRs,
    showFlash: (msg, kind) => log.flash.push([msg, kind]),
  })
  return { h, log }
}

test('3574: kastet fejl i hentning af stævnelisten efter gemt siger gemt og at listen hentes igen', async () => {
  fakeClient()
  const { h, log } = handlers(async () => { throw new Error('synthetic network') })
  await h.saveMeetResult()
  assert.equal(log.flash.length, 1)
  assert.equal(log.flash[0][1], 'error')
  assert.match(log.flash[0][0], /^Resultatet er gemt, men listen kunne ikke hentes.*hentes igen/)
  assert.doesNotMatch(log.flash[0][0], /forbindelsen blev afbrudt/)
  assert.deepEqual(log.form, [null])
  assert.equal(log.saving.at(-1), false)
})

test('3574: kastet fejl i hentning af rekorder efter gemt giver samme besked', async () => {
  fakeClient()
  const { h, log } = handlers(async () => {}, async () => { throw new Error('synthetic network') })
  await h.saveMeetResult()
  assert.equal(log.flash.length, 1)
  assert.match(log.flash[0][0], /^Resultatet er gemt, men listen kunne ikke hentes.*hentes igen/)
  assert.deepEqual(log.form, [null])
})

test('3574: uden fejl i hentningen er beskeden uændret succes', async () => {
  fakeClient()
  const { h, log } = handlers(async () => {})
  await h.saveMeetResult()
  assert.deepEqual(log.flash, [['Stævneresultat registreret', 'success']])
})
