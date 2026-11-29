import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { mount, nodes, text } from './reactFixture.mjs'
import { profileModel } from '../profile/profileModel.mjs'
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'react' && context.parentURL === new URL('./KostMaal.mjs', import.meta.url).href)
    return { url: new URL('./reactFixture.mjs', import.meta.url).href, shortCircuit: true }
  return next(specifier, context)
} })
const { default: KostMaal } = await import('./KostMaal.mjs')

// Ordre 2594: coachens Kost & mål viser atletens mål med samme ord som atleten i Profil. Syntetiske data.
const props = goal => ({ enabled: true, athlete: { id: 'synthetic-maal-athlete', goal, kcal_target: 3000 }, today: '2026-11-16', weightLogs: [] })
const linje = goal => nodes(mount(KostMaal, props(goal)).render(), n => n.props?.['data-atlet-maal'] !== undefined)

test('cut, maintain og bulk viser samme ord som atletens profil', () => {
  for (const [kode, ord] of [['cut', 'Vægttab'], ['maintain', 'Vedligehold'], ['bulk', 'Opbygning']]) {
    assert.equal(profileModel({ goal: kode }).goal, ord)
    assert.equal(text(linje(kode)[0]), `Mål: ${ord}`)
  }
})

test('fri tekst vises uændret, som atleten ser den', () => {
  assert.equal(text(linje('  Peaking mod stævne ')[0]), 'Mål: Peaking mod stævne')
})

test('uden mål er der ingen linje og ingen tom tekst', () => {
  for (const goal of [undefined, null, '', '   ', 5]) {
    assert.equal(linje(goal).length, 0)
    assert.ok(!text(mount(KostMaal, props(goal)).render()).includes('Mål:'))
  }
})
