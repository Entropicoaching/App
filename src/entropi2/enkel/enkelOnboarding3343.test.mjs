// Ordre 3343 (Marc 7. dec.: "har nogle atleter der stadig er emget forvirret over appen"): en ny atlet ser velkomsten
// også i Enkel visning, under samme betingelse som fuld Hjem, uden de trin enkel ikke har.
import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { resetFake } from '../../appRev2Fakes.mjs'

registerHooks({ resolve(specifier, context, next) {
  if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier) || specifier.endsWith('/progressionState.js'))
    return { url: new URL('../../appRev2Fakes.mjs', import.meta.url).href, shortCircuit: true }
  if (specifier.startsWith('.') && context.parentURL && !/\.[a-z]+$/i.test(specifier)) {
    const url = new URL(specifier + '.js', context.parentURL)
    if (existsSync(url)) return { url: url.href, shortCircuit: true }
  }
  return next(specifier, context)
} })
const { createElement: h } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { setEnkelVisning } = await import('../../enkelVisning.js')
const { default: HomeSession } = await import('../home/HomeSession.mjs')

const ATLET = 'synthetic-a'
const memory = () => {
  const map = new Map()
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), map }
}
const noop = () => {}
function visning({ enkel, ny, extra = {} }) {
  resetFake()
  const storage = memory()
  setEnkelVisning(ATLET, enkel, storage)
  return renderToStaticMarkup(h(HomeSession, { enabled: true, storage, onLogSet: noop, setLogInputs: noop, parsePlannedRpe: noop,
    athlete: { id: ATLET, name: 'Testatlet Syntetisk', onboarding_completed_at: ny ? null : '2026-12-01T10:00:00Z' },
    allWeeks: [], currentWeek: null, exerciseLogs: [], messages: [], getNow: () => new Date('2026-12-08T10:00:00Z'),
    saveReadiness: noop, setReadinessInput: noop, logWeight: noop, setWeightInput: noop, ...extra }))
}

test('3343: ny atlet ser velkomsten i enkel visning, uden trin enkel ikke har', () => {
  const html = visning({ enkel: true, ny: true })
  assert.match(html, /data-home-onboarding/)
  assert.match(html, /Trin 1 af 2/)
  assert.match(html, /Velkommen, Testatlet/)
  assert.doesNotMatch(html, /Start dagens pas|Godkendt|Åbn kost/)
})

test('3343: færdig atlet ser den ikke i enkel visning', () => {
  assert.doesNotMatch(visning({ enkel: true, ny: false }), /data-home-onboarding/)
})

test('3343: coachens forhåndsvisning (readOnly) er ikke enkel (fuld Hjem tager over)', () => {
  assert.doesNotMatch(visning({ enkel: true, ny: true, extra: { readOnly: true } }), /Trin 1 af 2/)
})

test('3343: fuld visning er uændret (ingen enkel-markering, velkomsten kommer fra Hjem)', () => {
  const html = visning({ enkel: false, ny: true })
  assert.doesNotMatch(html, /Trin 1 af 2/)
  const src = readFileSync(new URL('../home/HomeSession.mjs', import.meta.url), 'utf8')
  assert.match(src, /enkel && props\.athlete\?\.onboarding_completed_at == null/)
  const hjem = readFileSync(new URL('../home/AthleteHome.mjs', import.meta.url), 'utf8')
  assert.match(hjem, /!props\.sessionReadOnly && athlete\?\.onboarding_completed_at == null && h\(HomeOnboarding/)
})
