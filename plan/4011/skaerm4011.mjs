import { join } from 'node:path'
import { createMockSupabase } from '../../e2e/mock-supabase.mjs'
import { COACH_USER, buildSeed, ATHLETE_ID, EXERCISE_ID } from '../../e2e/fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from '../../e2e/harness.mjs'
const NOW = new Date('2026-12-09T10:00:00Z')
const data = buildSeed({ now: NOW })
data.tables.exercise_logs.push({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', exercise_id: EXERCISE_ID, athlete_id: ATHLETE_ID, set_number: 1, weight: 80, reps_completed: 5, note: null, rpe_actual: 8, rpe_planned: 8, skipped: false, logged_at: '2026-12-09T08:00:00.000Z' })
const mock = createMockSupabase(data); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
  await page.clock.setFixedTime(NOW)
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(COACH_USER.email)
  await page.locator('#athlete-auth-password').fill(COACH_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.waitForTimeout(4000)
  await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click().catch(e => console.log('klik:', e.message.slice(0,100)))
  await page.waitForTimeout(3000)
  await page.getByText(/^Mere/).first().click({timeout:8000}).catch(e=>console.log('mere'))
  await page.locator('button:has-text("Hjem")').first().click({timeout:8000}).catch(e=>console.log('hjem'))
  await page.waitForTimeout(2500)
  await page.evaluate(() => document.querySelectorAll('details').forEach(d => d.open = true))
  await page.waitForTimeout(800)
  const t = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '))
  console.log(/Pas klaret/.test(t), t.match(/Pas klaret.{0,60}/)?.[0])
  await page.screenshot({ path: join(import.meta.dirname, 'kort-1280.png') })
} catch (e) { console.error('FEJL', e.message); process.exitCode = 1 }
finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
