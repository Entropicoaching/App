// ORDRE 2626 · maaler hvor det, den rolige forside (2566m) foldede vaek, staar paa coachens atletside. 390 px moerk.
// Koersel: E2E_VITE_PORT=5626 E2E_MOCK_PORT=8926 VITE_SUPABASE_URL=http://127.0.0.1:8926 node e2e/coach-atletside-2626.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { seed as seed2566 } from './coach-forside-overblik-2566m.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const FAST = Date.parse('2026-11-28T08:00:00Z')
export function seed() {
  const data = seed2566(), t = data.tables
  const a = navn => t.athletes.find(x => x.name === navn)
  t.messages.push({ id: '26267777-7777-4777-8777-000000000001', athlete_id: a('Atlet Alfa').id, sender_role: 'athlete', content: 'Syntetisk besked: knaeet', category: 'besked',
    read_by_coach: false, read_at: null, created_at: new Date(FAST - 3600000).toISOString() })
  // Charlie: kun denne uge, ingen uge til naeste mandag (Mangler ny uge). Lima: kun en uge fra 9. nov. (programmet er udloebet).
  const uden = (navn, fn) => t.weeks.filter(w => w.athlete_id === a(navn).id && fn(w)).forEach(w => t.weeks.splice(t.weeks.indexOf(w), 1))
  uden('Atlet Charlie', w => w.week_number === 2)
  uden('Atlet Lima', () => true)
  t.weeks.push({ id: '26262222-2222-4222-8222-000000000001', athlete_id: a('Atlet Lima').id, week_number: 1, block_name: 'Base', start_date: '2026-11-09' })
  return data
}
async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
    await page.clock.setFixedTime(new Date(FAST))
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-u11-atlet]').first().waitFor({ state: 'attached', timeout: 30000 })
    await page.waitForTimeout(2500)
    const ugen = await page.evaluate(() => { const d = document.querySelector('[data-coach-fold="ugen"]'); if (d) d.open = true; return d?.innerText.replace(/\s+/g, ' ') })
    console.log('UGEN:', ugen)
    for (const navn of (process.env.ATLETER || 'Alfa,India,Juliet,Delta,Kilo').split(',')) {
      await page.goto(APP_URL); await page.locator('[data-u11-atlet]').first().waitFor({ state: 'attached', timeout: 30000 }); await page.waitForTimeout(1500)
      await page.getByRole('button', { name: `Åbn programmet for Atlet ${navn}` }).click()
      await page.waitForTimeout(2500)
      const tekst = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 1800))
      console.log(`ATLET ${navn}:`, tekst)
      await page.screenshot({ path: join(OUT_DIR, `2626-${navn}.png`) })
      const kraev = { Charlie: /Mangler ny uge: ingen uge sendt til 30. nov./, Lima: /Programmet er udløbet/, Kilo: /Ny uge sendt/ }[navn]
      if (kraev) { const linje = await page.locator('[data-atletside-ugestatus]').first().innerText(); if (!kraev.test(linje)) throw new Error(navn + ': ' + linje) }
    }
  } catch (err) { console.error('FEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}
main()
