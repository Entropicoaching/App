// Ordre 3300: Pas lavet gemmer kun rene tal fra reps-teksten, og planlinjen viser coachens intensitet, som den står.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'

// ugeHjaelp.js henter supabase; kun tjenestegrænsen er falsk (som i enkelVisning3190.test.mjs).
registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier))
    return { url: new URL('../../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { planReps, planLinje, planlagteSaet, pasStatus } = await import('./enkelPas.mjs')
const { parsePlannedRpe } = await import('../../athlete/ugeHjaelp.js')

test('planReps gemmer rene heltal, intervaller og "N pr. side"', () => {
  assert.equal(planReps('8'), 8)
  assert.equal(planReps('8-10'), 8)
  assert.equal(planReps('10 pr. side'), 10)
})

test('planReps giver null for tid, AMRAP med tal, gentagelser og lister', () => {
  for (const t of ['30 sek', '5 min', 'AMRAP 10', '3x5', '10/8/6', '8-10-12']) assert.equal(planReps(t), null, t)
})

test('tekst-reps gemmes ikke af Pas lavet og tælles som skriv selv', () => {
  const ex = { id: 'p1', sets: 2, reps: '30 sek', intensity: '', recommended_weight: 0 }
  const session = { exercises: [ex, { id: 'e2', sets: 1, reps: '5', intensity: 'RPE 8', recommended_weight: 80 }] }
  assert.deepEqual(planlagteSaet(session, [], parsePlannedRpe).map(s => s.exerciseId), ['e2'])
  assert.equal(pasStatus(session, []).skrivSelv, 2)
})

test('planLinje viser coachens intensitet, som den står, også ved siden af kg', () => {
  const ex = intensity => ({ sets: 3, reps: '5', intensity, recommended_weight: 80 })
  assert.equal(planLinje(ex('RPE 7-8'), parsePlannedRpe), '3 sæt × 5 gentagelser · 80 kg · RPE 7-8')
  assert.equal(planLinje(ex('2 RIR'), parsePlannedRpe), '3 sæt × 5 gentagelser · 80 kg · stop med 2 gentagelser tilbage (2 RIR)')
  assert.equal(planLinje(ex('80%'), parsePlannedRpe), '3 sæt × 5 gentagelser · 80 kg · 80%')
  assert.equal(planLinje(ex('RPE 8, backoff -10%'), parsePlannedRpe), '3 sæt × 5 gentagelser · 80 kg · RPE 8, backoff -10%')
  assert.equal(planLinje(ex('RPE 8'), parsePlannedRpe), '3 sæt × 5 gentagelser · 80 kg · RPE 8 (stop med 2 gentagelser tilbage)')
  assert.equal(planLinje({ sets: 3, reps: '5', intensity: 'RPE 8' }, parsePlannedRpe), '3 sæt × 5 gentagelser · vælg selv vægten · RPE 8 (stop med 2 gentagelser tilbage)')
  assert.equal(planLinje({ sets: 3, reps: '5', intensity: 'RPE 7-8' }, parsePlannedRpe), '3 sæt × 5 gentagelser · vælg selv vægten · RPE 7-8')
})
