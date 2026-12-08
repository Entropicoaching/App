// ORDRE 3349: "Se ugen" paa Hjem i Enkel visning viser naeste uges pas i enkel Program, og signalet bruges kun een gang.
// Mock, syntetisk atlet, 390 px lys og moerk. Egen koersel:
// E2E_VITE_PORT=5349 E2E_MOCK_PORT=8349 VITE_SUPABASE_URL=http://127.0.0.1:8349 node e2e/enkel-naeste-uge-3349.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, buildSeed } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const FAST = new Date('2026-12-02T09:00:00+01:00')
const UD = process.env.UD || 'C:/Users/nugga/Hara/plan/3349'
mkdirSync(UD, { recursive: true })
const flad = t => t.replace(/\s+/g, ' ').trim()

function seed() {
  const s = buildSeed({ now: FAST }); const t = s.tables
  t.weeks[0].start_date = '2026-11-30'
  t.weeks.push({ id: '33490000-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, week_number: 2, block_name: 'Base', start_date: '2026-12-07' })
  t.sessions.push({ id: '33490000-0000-4000-8000-000000000002', week_id: '33490000-0000-4000-8000-000000000001', title: 'Naeste uge Dag 1',
    session_order: 1, weekday: 0, athlete_rating: null, athlete_comment: null })
  t.exercises.push({ id: '33490000-0000-4000-8000-000000000003', session_id: '33490000-0000-4000-8000-000000000002', name: 'Marktræk next',
    sets: 3, reps: '5', intensity: 'RPE 8', note: null, exercise_order: 1, recommended_weight: 90 })
  return s
}

async function koer(browser, scheme) {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: scheme })
  await ctx.addInitScript(id => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
  }, ATHLETE_ID)
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  try {
    await page.clock.setFixedTime(FAST)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 25000 })
    const hjem = flad(await page.locator('body').innerText())
    await page.locator('[data-enkel-kommer="naeste-uge"]').click()
    await page.locator('[data-enkel-naeste-uge]').waitFor({ state: 'visible' })
    const naeste = flad(await page.locator('body').innerText())
    await page.screenshot({ path: join(UD, `naeste-uge-390-${scheme}.png`) })
    await page.locator('[data-enkel-tilbage-uge]').click()
    const tilbage = flad(await page.locator('body').innerText())
    const signal = await page.evaluate(() => sessionStorage.getItem('entropi-se-ugen-2909'))
    return { scheme, hjem, naeste, tilbage, signal, fejl }
  } finally { await ctx.close(); await mock.close?.() }
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser(); const r = []
  try { for (const scheme of ['light', 'dark']) r.push(await koer(browser, scheme)) }
  finally { await browser.close(); await vite.stop() }
  for (const x of r) {
    console.log(`MAAL ${x.scheme}\n  naeste: ${x.naeste.slice(0, 300)}\n  tilbage: ${x.tilbage.slice(0, 200)}`)
    assert.match(x.hjem, /Næste uges program er klar/, `Hjem tilbyder Se ugen (${x.scheme})`)
    assert.match(x.naeste, /Marktræk next/, `næste uges pas vises (${x.scheme})`)
    assert.match(x.naeste, /7\. dec 2026 til 13\. dec 2026/, `ugens datoer (${x.scheme})`)
    assert.doesNotMatch(x.naeste, /Squat/, `ikke denne uges pas (${x.scheme})`)
    assert.match(x.tilbage, /Squat/, `Tilbage viser denne uge (${x.scheme})`)
    assert.equal(x.signal, null, `signalet er brugt (${x.scheme})`)
    assert.deepEqual(x.fejl, [], `ingen browserfejl (${x.scheme})`)
  }
  console.log('enkel-naeste-uge-3349: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
