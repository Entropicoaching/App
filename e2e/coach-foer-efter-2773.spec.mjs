// ORDRE 2773: coachens Analyse-fane viser før/efter med atletens rigtige videoer uden flag (mock, syntetisk coach og klip, 390x844, lys og moerk).
// Koersel: E2E_VITE_PORT=5773 E2E_MOCK_PORT=8973 VITE_SUPABASE_URL=http://127.0.0.1:8973 SKAERM=<sti-uden-endelse> node e2e/coach-foer-efter-2773.spec.mjs
import assert from 'node:assert/strict'
import { buildSeed, COACH_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
const s = buildSeed({ withAnalyzedVideo: true })
const f = s.tables.video_analyses[0]
const dag = (n) => new Date(Date.now() - n * 86400000).toISOString()
const raekke = (id, n, kg, rom) => ({ ...f, id, client_analysis_id: id, status: 'coach_approved', load_kg: kg, analyzed_at: dag(n), video_path: `${f.athlete_id}/${id}.mp4`, metrics: { rom_cm: { value: rom }, bar_drift_cm: { value: 3.2 } } })
s.tables.video_analyses = [raekke('syn-nyeste', 2, 125, 51.5), raekke('syn-midt', 20, 120, 50), raekke('syn-aeldste', 60, 110, 47.2)]
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
for (const r of s.tables.video_analyses) await fetch(`http://127.0.0.1:${MOCK_PORT}/storage/v1/object/videocoach-uploads/${r.video_path}`, { method: 'POST', headers: { 'content-type': 'video/mp4' }, body: Buffer.from('syntetisk') })
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage()
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().waitFor({ timeout: 20000 })
    await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first().click()
    await page.waitForTimeout(1500)
    await page.locator('button[aria-expanded]').filter({ hasText: '▾' }).first().click()
    await page.getByRole('button', { name: /Analyse$/ }).click()
    const sektion = page.locator('section[aria-label="Før og efter"]')
    await sektion.waitFor({ state: 'visible', timeout: 15000 })
    await page.waitForFunction(() => document.querySelectorAll('section[aria-label="Før og efter"] video[src]').length === 2, null, { timeout: 15000 }).catch(async e => { console.log(await sektion.innerText()); throw e })
    const tekst = await sektion.innerText()
    assert.match(tekst, /110 kg/, `${tema}: ældste last`); assert.match(tekst, /125 kg/, `${tema}: nyeste last`)
    assert.match(tekst, /47,2 cm/, `${tema}: ældste ROM`); assert.match(tekst, /51,5 cm/, `${tema}: nyeste ROM`)
    assert.equal(await page.getByText('Syntetiske videospillere').count(), 0, `${tema}: ingen demo`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret scroll`)
    if (process.env.SKAERM) await sektion.scrollIntoViewIfNeeded().then(() => page.screenshot({ path: process.env.SKAERM + '-' + tema + '.png' }))
    assert.deepEqual(fejl, [], `${tema}: sidefejl`)
    await ctx.close(); console.log(`${tema}: OK`)
  }
  console.log('coach-foer-efter-2773: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
