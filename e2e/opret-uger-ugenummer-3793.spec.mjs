// ORDRE 3793: coachens Opret uger giver rigtige ugenumre og rigtigt athlete_id; absurd ugenummer giver dansk linje og ingen skrivning (mock, syntetisk, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5793 E2E_MOCK_PORT=8993 VITE_SUPABASE_URL=http://127.0.0.1:8993 SKAERM=<sti-uden-endelse> node e2e/opret-uger-ugenummer-3793.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const idag = new Date().toISOString().slice(0, 10)
const uge = (n, nummer) => ({ id: `4444444${n}-4444-4444-8444-444444444444`, athlete_id: ATHLETE_ID, week_number: nummer, block_name: 'Base', start_date: idag })
const vite = await startVite(), browser = await launchBrowser()
let mock
async function aabnPlan(tema, ugeNumre) {
  const s = buildSeed()
  s.tables.weeks = ugeNumre.map((nr, i) => uge(i + 1, nr))
  mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
  const page = await ctx.newPage()
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { timeout: 120000 }); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL, { timeout: 120000 })
  await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().waitFor({ timeout: 20000 })
  await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Periodiseringsplan' }).click()
  await page.getByRole('button', { name: /Peaking mod stævne/ }).click()
  return { ctx, page, fejl }
}
const ugerNu = () => mock.table('weeks').filter(w => w.athlete_id === ATHLETE_ID)
try {
  for (const tema of ['lys', 'moerk']) {
    // 1. atlet med 2 uger: nye uger 3 og frem, rigtigt athlete_id
    let { ctx, page, fejl } = await aabnPlan(tema, [1, 2])
    const knap = page.getByRole('button', { name: /^Opret 11 uger$/ })
    await knap.waitFor({ timeout: 10000 })
    if (process.env.SKAERM && tema === 'lys') await knap.scrollIntoViewIfNeeded().then(() => page.screenshot({ path: process.env.SKAERM + '-plan-' + tema + '.png' }))
    await knap.click()
    await page.waitForFunction(() => !/Opret 11 uger/.test(document.body.innerText), null, { timeout: 15000 })
    const nye = ugerNu().filter(w => ![1, 2].includes(w.week_number)).map(w => w.week_number).sort((a, b) => a - b)
    assert.deepEqual(nye, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], `${tema}: nye ugenumre`)
    assert.equal(ugerNu().length, 13, `${tema}: 2 gamle og 11 nye`)
    assert.ok(mock.table('weeks').every(w => w.athlete_id === ATHLETE_ID), `${tema}: athlete_id er atletens id`)
    assert.ok(mock.table('weeks').every(w => typeof w.athlete_id === 'string'), `${tema}: athlete_id er tekst`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret scroll`)
    assert.deepEqual(fejl, [], `${tema}: sidefejl`)
    await ctx.close(); await mock.close(); console.log(`${tema}: opret uger OK`)

    // 2. absurd ugenummer: dansk linje, ingen skrivning
    ;({ ctx, page, fejl } = await aabnPlan(tema, [1, 2147483647]))
    const foer = mock.table('weeks').length
    await page.getByRole('button', { name: /^Opret 11 uger$/ }).click()
    const linje = page.getByText('Ugenummeret skal være et helt tal fra 1 til 2147483647. Der blev ikke oprettet uger.')
    await linje.waitFor({ timeout: 10000 })
    await page.waitForTimeout(800)
    assert.equal(mock.table('weeks').length, foer, `${tema}: ingen skrivning`)
    if (process.env.SKAERM && tema === 'moerk') await page.screenshot({ path: process.env.SKAERM + '-absurd-' + tema + '.png' })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret scroll (absurd)`)
    assert.deepEqual(fejl, [], `${tema}: sidefejl (absurd)`)
    await ctx.close(); await mock.close(); console.log(`${tema}: absurd OK`)
  }
  console.log('opret-uger-ugenummer-3793: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock?.close().catch(() => {}) }
