// Ordre 2583: samtalens videorække viser løft, kg, reps og RPE. Coach i Samtale, 390 px, lys og mørk, syntetiske data (Testatlet).
// Kørsel: E2E_VITE_PORT=5283 E2E_MOCK_PORT=8983 VITE_SUPABASE_URL=http://127.0.0.1:8983 node e2e/video-samtale-loeft-2583.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const ago = minutes => new Date(Date.now() - minutes * 60000).toISOString()

function seed() {
  const data = buildSeed()
  data.tables.messages = []
  data.tables.video_analyses = [
    { id: 'dddddddd-2583-4583-8583-dddddddddd01', athlete_id: ATHLETE_ID, lift: 'squat', variation: 'competition_squat', load_kg: 140, reps_count: 3, rpe: 8,
      status: 'draft', source_mode: 'athlete_submission', analysis_state: null, created_at: ago(30) },
    { id: 'dddddddd-2583-4583-8583-dddddddddd02', athlete_id: ATHLETE_ID, lift: 'bench', variation: 'competition_bench', load_kg: 92.5, reps_count: 5, rpe: null,
      status: 'shared', source_mode: 'athlete_submission', analysis_state: null, created_at: ago(300), athlete_seen_at: null,
      athlete_feedback: { focus: [{ text: 'Syntetisk: hold albuerne ind' }] } },
    { id: 'dddddddd-2583-4583-8583-dddddddddd03', athlete_id: ATHLETE_ID, lift: null, variation: null, load_kg: null, reps_count: null, rpe: null,
      status: 'shared', source_mode: 'athlete_submission', analysis_state: null, created_at: ago(600), athlete_seen_at: null,
      athlete_feedback: { focus: [{ text: 'Syntetisk: klip uden tal' }] } },
  ]
  return data
}

async function run(browser, scheme) {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: scheme })
  try {
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 20000 })
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).click()
    await page.getByRole('button', { name: /^Beskeder/ }).first().click()
    await page.locator('ol > li').first().waitFor({ state: 'visible', timeout: 20000 })
    await page.locator('[data-video-set]').first().waitFor({ state: 'visible', timeout: 20000 })
    const lines = await page.locator('[data-video-set]').evaluateAll(nodes => nodes.map(n => n.innerText))
    assert.deepEqual(lines.sort(), ['Bænkpres · 92,5 kg × 5', 'Squat · 140 kg × 3 · RPE 8'], `${scheme}: én linje pr. klip med tal, ingen for klippet uden: ${JSON.stringify(lines)}`)
    assert.equal(await page.locator('ol > li').count(), 3, `${scheme}: tre klip i samtalen`)
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    assert.ok(width <= 391, `${scheme}: vandret scroll på 390 px: ${width}`)
  } finally {
    await page.close().catch(() => {})
    await mock.close().catch(() => {})
  }
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  try {
    for (const scheme of ['light', 'dark']) await run(browser, scheme)
    console.log('GRØN: samtalens videorække viser løft, kg, reps og RPE, lys og mørk, 390 px, ingen vandret scroll.')
  } catch (err) {
    console.error('FEJL:', err.message); process.exitCode = 1
  } finally {
    await browser.close().catch(() => {})
    await vite.stop().catch(() => {})
  }
}
main()
