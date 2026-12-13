// ORDRE 4027: en ny bruger uden athletes-raekke ser "Naesten klar" (ikke "Dataene kunne ikke hentes"), og naar coachen
// har oprettet raekken med samme mail, kobler claim_athlete_profile_v3 ved naeste login og atleten lander paa Hjem (390x844).
// Egen koersel: `npm run e2e:ny-atlet-ikke-koblet-4027`. Billeder: UDMAPPE=<sti> (hoejst 2).
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { buildSeed, COACH_USER } from './fixtures.mjs'

const OUT_DIR = process.env.UDMAPPE || ''
if (OUT_DIR) mkdirSync(OUT_DIR, { recursive: true })
const NY = { email: 'ny-atlet-4027@e2e.test', password: 'e2e-pass-ny-4027' }

async function main() {
  const { createMockSupabase } = await import('./mock-supabase.mjs')
  const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
  const vite = await startVite()
  const browser = await launchBrowser()
  const mock = createMockSupabase(buildSeed())
  await mock.listen(MOCK_PORT)
  try {
    // Signup som i produktion: ny bruger og profil, men ingen athletes-raekke med denne mail.
    const su = await fetch(`http://127.0.0.1:${MOCK_PORT}/auth/v1/signup`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(NY),
    })
    assert.equal(su.status, 200)
    assert.equal(mock.table('athletes').filter(a => a.email === NY.email).length, 0)

    async function login(navn) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
      const page = await ctx.newPage()
      page.on('pageerror', err => console.error('[browser pageerror ' + navn + ']', err.message))
      await page.goto(APP_URL)
      await page.locator('#athlete-auth-email').fill(NY.email)
      await page.locator('#athlete-auth-password').fill(NY.password)
      await page.getByRole('button', { name: 'Log ind' }).click()
      return { ctx, page }
    }

    // 1) Uden kobling: "Naesten klar" og coach-knappen, ikke datafejl.
    const a = await login('foer')
    await a.page.getByText('Næsten klar.').waitFor({ state: 'visible', timeout: 15000 })
    await a.page.getByRole('link', { name: 'Skriv til din coach' }).waitFor({ state: 'visible', timeout: 5000 })
    assert.doesNotMatch(await a.page.evaluate(() => document.body.innerText), /Dataene kunne ikke hentes/)
    if (OUT_DIR) await a.page.screenshot({ path: join(OUT_DIR, '4027-1-naesten-klar.png') })
    await a.ctx.close()

    // 2) Coachen opretter raekken med samme mail; naeste login kobler og viser Hjem.
    mock.table('athletes').push({
      id: 'cccccccc-4027-4027-8027-cccccccccccc', user_id: null, name: 'Testatlet Fire', coach_id: COACH_USER.id,
      email: NY.email, status: 'active', hidden: false, snooze_until: null, competition_date: null,
      onboarding_completed_at: new Date().toISOString(), enkel_visning: null,
    })
    const b = await login('efter')
    await b.page.getByText('Din coach er ved at lægge dit program').waitFor({ state: 'visible', timeout: 20000 })
    assert.doesNotMatch(await b.page.evaluate(() => document.body.innerText), /Næsten klar|Dataene kunne ikke hentes/)
    assert.ok(mock.table('athletes').find(r => r.email === NY.email).user_id, 'raekken blev koblet')
    if (OUT_DIR) await b.page.screenshot({ path: join(OUT_DIR, '4027-2-hjem.png') })
    await b.ctx.close()

    console.log('ny-atlet-ikke-koblet-4027: OK (Naesten klar uden kobling, kobling og Hjem efter coach-raekke)')
  } finally {
    await mock.close().catch(() => {}); await browser.close().catch(() => {}); await vite.stop().catch(() => {})
  }
}
main().catch(err => { console.error(err); process.exit(1) })
