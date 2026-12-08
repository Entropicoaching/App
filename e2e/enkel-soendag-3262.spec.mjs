// ORDRE 3262: kan atleten i enkel visning om mandagen markere forrige uges glemte søndagspas som lavet med højst to tryk?
// Mock, syntetisk atlet 390 px, fast dato mandag 7. dec. 2026. Intet log på søndagspasset.
// Egen kørsel: E2E_VITE_PORT=5262 E2E_MOCK_PORT=8262 VITE_SUPABASE_URL=http://127.0.0.1:8262 node e2e/enkel-soendag-3262.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-07T09:00:00+01:00')
const logs = mock => mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID)
async function until(fn, timeout = 20000) {
  const end = Date.now() + timeout
  for (;;) {
    const v = await fn(); if (v) return v
    if (Date.now() > end) throw new Error('tiden løb ud')
    await new Promise(r => setTimeout(r, 200))
  }
}

function seedMandag() {
  const seed = buildSeed({ now: FAST })
  const uge = seed.tables.weeks[0]
  const forrige = new Date(uge.start_date + 'T00:00:00Z'); forrige.setUTCDate(forrige.getUTCDate() - 7)
  seed.tables.weeks.unshift({ id: '30000000-0000-4000-8000-000000003262', athlete_id: ATHLETE_ID, week_number: 0, block_name: 'Base',
    start_date: forrige.toISOString().slice(0, 10) })
  seed.tables.sessions.push({ id: '30000000-0000-4000-8000-000000003263', week_id: '30000000-0000-4000-8000-000000003262',
    title: 'Dag 7 — Dødløft', session_order: 1, weekday: 6, athlete_rating: null, athlete_comment: null })
  seed.tables.exercises.push({ id: '30000000-0000-4000-8000-000000003264', session_id: '30000000-0000-4000-8000-000000003263',
    name: 'Dødløft', sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 120 })
  return seed
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  let resultat
  try {
    const mock = createMockSupabase(seedMandag()); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(10000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    try {
      await page.clock.setFixedTime(FAST)
      await page.goto(APP_URL, { timeout: 90000 })
      await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
      await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
      await page.waitForTimeout(1500)
      const soendag = page.locator('[data-enkel-pas]').filter({ hasText: 'Søndag' })
      const synlig = await soendag.count()
      let tryk = 0, raekker = []
      if (synlig > 0) {
        await soendag.first().locator('[data-enkel-pas-lavet]').click(); tryk++
        await until(() => logs(mock).length >= 3, 30000)
        await soendag.first().locator('[data-enkel-lavet]').waitFor({ state: 'visible', timeout: 20000 })
        raekker = logs(mock)
      }
      resultat = { synlig, tryk, raekker: raekker.length, noter: [...new Set(raekker.map(r => r.note))],
        exerciseIds: [...new Set(raekker.map(r => r.exercise_id))], fejl }
    } finally { await ctx.close(); await mock.close?.() }
  } finally { await browser.close(); await vite.stop() }
  console.log('RESULTAT ' + JSON.stringify(resultat))
  assert.ok(resultat.synlig > 0, 'søndagspasset fra forrige uge står i Enkel visning om mandagen')
  assert.ok(resultat.tryk <= 2, 'højst to tryk')
  assert.equal(resultat.raekker, 3, 'alle tre sæt gemt')
  assert.deepEqual(resultat.noter, ['Pas lavet'])
  assert.deepEqual(resultat.fejl, [])
  console.log('enkel-soendag-3262: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
