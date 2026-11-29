// Ordre 2575: coachen ser en coachtekst på atletens klip, feedbackens afsnit har overskrifter.
// Syntetiske data (Testatlet), 390 px, lys og mørk, som coach og som atlet. Kør: node e2e/video-samtale-2575.spec.mjs
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const ago = minutes => new Date(Date.now() - minutes * 60000).toISOString()
const NOTE = 'Syntetisk note: tung i bunden'

function seed() {
  const data = buildSeed()
  data.tables.messages = []
  data.tables.video_analyses = [
    { id: 'dddddddd-2575-4575-8575-dddddddddd01', athlete_id: ATHLETE_ID, lift: 'squat', variation: 'competition_squat', load_kg: 100, reps_count: null,
      status: 'draft', source_mode: 'athlete_submission', analysis_state: null, session_context: { athlete_note: NOTE }, created_at: ago(30) },
    { id: 'dddddddd-2575-4575-8575-dddddddddd02', athlete_id: ATHLETE_ID, lift: 'bench', variation: 'competition_bench', load_kg: 80, reps_count: null,
      status: 'shared', source_mode: 'athlete_submission', analysis_state: null, created_at: ago(300), athlete_seen_at: null,
      athlete_feedback: { works: [{ text: 'Syntetisk: stabil start' }], focus: [{ text: 'Syntetisk: hold albuerne ind' }], next_set: [{ text: 'Syntetisk: tag pause' }] } },
  ]
  return data
}

async function login(page, user) {
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
const occurrences = (text, part) => text.split(part).length - 1

async function run(browser, scheme, role) {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: scheme })
  try {
    if (role === 'coach') {
      await login(page, COACH_USER)
      await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 20000 })
      await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).click()
    } else await login(page, ATHLETE_USER)
    await page.getByRole('button', { name: /^Beskeder/ }).first().click()
    await page.locator('ol > li').first().waitFor({ state: 'visible', timeout: 20000 })
    // Listen bygges om ved hver åbning, så åbn én ad gangen.
    for (let i = 0; i < 6 && await page.locator('ol > li > button[aria-expanded="false"]').count(); i++) {
      await page.locator('ol > li > button[aria-expanded="false"]').first().click(); await page.waitForTimeout(500)
    }
    const rows = await page.locator('ol > li').evaluateAll(items => items.map(li => li.innerText))
    const all = rows.join('\n')
    const draft = rows.find(row => row.includes(NOTE)); const shared = rows.find(row => row.includes('stabil start'))
    assert.ok(shared && (role === 'athlete' || draft), `${role}/${scheme}: begge klip skal stå i samtalen: ${JSON.stringify(rows)}`)
    if (role === 'coach') {
      assert.equal(occurrences(all, 'venter på dit svar'), 1, 'coachteksten står én gang')
      assert.match(draft, /Atletens klip kl\. \d\d\.\d\d · venter på dit svar/)
      assert.equal(occurrences(all, 'Sendt til Marc'), 0, 'coachen ser ikke atletens kvittering')
    } else {
      // Mockens atletvej viser kun det delte klip; kvitteringen tælles kun, hvis atletens eget udkast vises.
      assert.equal(occurrences(all, 'Sendt til Marc ✓'), draft ? 1 : 0, 'atletens kvittering står højst én gang')
      assert.equal(occurrences(all, 'venter på dit svar'), 0)
    }
    for (const title of ['Det virker:', 'Fokus:', 'Næste gang:']) assert.equal(occurrences(shared, title), 1, `${title} står én gang`)
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    assert.ok(width <= 391, `vandret scroll på 390 px: ${width}`)
  } finally {
    await page.close().catch(() => {})
    await mock.close().catch(() => {})
  }
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  try {
    for (const role of ['coach', 'athlete']) for (const scheme of ['light', 'dark']) await run(browser, scheme, role)
    console.log('GRØN: coachtekst og afsnitsoverskrifter, coach og atlet, lys og mørk, 390 px, ingen vandret scroll.')
  } catch (err) {
    console.error('FEJL:', err.message); process.exitCode = 1
  } finally {
    await browser.close().catch(() => {})
    await vite.stop().catch(() => {})
  }
}
main()
