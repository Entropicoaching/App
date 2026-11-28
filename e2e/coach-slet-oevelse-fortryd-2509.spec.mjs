// ORDRE 2509 · Slet øvelse viser "Øvelse slettet. Fortryd" i 8 s; Fortryd bevarer øvelsen, ellers slettes den efter fristen.
// Koersel: E2E_VITE_PORT=5500 E2E_MOCK_PORT=8900 VITE_SUPABASE_URL=http://127.0.0.1:8900 node e2e/coach-slet-oevelse-fortryd-2509.spec.mjs
import assert from 'node:assert/strict'
import { COACH_USER } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'
const s = seed(); const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const antal = navn => mock.table('exercises').filter(e => e.name === navn).length
try {
  for (const [bredde, hoejde, tema] of [[390, 844, 'lys'], [390, 844, 'moerk'], [1280, 800, 'lys'], [1280, 800, 'moerk']]) {
    const ctx = await browser.newContext({ viewport: { width: bredde, height: hoejde } }); const page = await ctx.newPage()
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
    await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click({ timeout: 15000 })
    await page.getByRole('button', { name: 'Dag 1 Squat', exact: true }).last().click({ timeout: 15000 })
    const slet = page.getByRole('button', { name: 'Slet Planke' })
    const ex = mock.table('exercises').find(e => e.name === 'Planke'); const foer = structuredClone(ex)
    // Fortryd: øvelsen kommer tilbage, rækken i databasen er uændret
    await slet.click({ timeout: 15000 })
    await page.getByText('Øvelse slettet: Planke.').waitFor({ timeout: 5000 })
    assert.equal(await slet.count(), 0, `${bredde} ${tema}: øvelsen skjules straks`)
    const fortryd = page.getByRole('button', { name: 'Fortryd sletning af Planke' })
    const b = await fortryd.boundingBox(); assert.ok(b.height >= 44 && b.x >= 0 && b.x + b.width <= bredde, `${bredde} ${tema}: Fortryd er 44 px og inden for skærmen`)
    await fortryd.click()
    await slet.waitFor({ timeout: 5000 })
    await page.waitForTimeout(9000)
    assert.equal(antal('Planke'), 1, `${bredde} ${tema}: Fortryd efterlader øvelsen i databasen`)
    assert.deepEqual(mock.table('exercises').find(e => e.id === foer.id), foer, `${bredde} ${tema}: samme felter og rækkefølge`)
    // Uden Fortryd: slettet efter fristen
    await slet.click()
    await page.getByText('Øvelse slettet: Planke.').waitFor({ timeout: 5000 })
    assert.equal(antal('Planke'), 1, `${bredde} ${tema}: intet slettet inden fristen`)
    await page.getByText('Øvelse slettet: Planke.').waitFor({ state: 'detached', timeout: 15000 })
    assert.equal(antal('Planke'), 0, `${bredde} ${tema}: slettet efter fristen`)
    assert.equal(await slet.count(), 0)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen vandret overløb')
    if (bredde === 390 && tema === 'lys') { await page.getByRole('button', { name: 'Slet Pausesquat' }).click(); await page.screenshot({ path: '../2509-skaerm.png' }) }
    mock.table('exercises').splice(0, mock.table('exercises').length, ...structuredClone(seed().tables.exercises))
    await ctx.close()
  }
  console.log('coach-slet-oevelse-fortryd-2509: OK (390 og 1280, lys og mørk)')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
