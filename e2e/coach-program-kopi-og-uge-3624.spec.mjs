// ORDRE 3624 · coachen kopierer et pas til en anden uge (ét kald fejler, nyt forsøg giver ét pas), skriver ugyldigt ugenummer og vælger blok efter kopi.
// Koersel: E2E_VITE_PORT=5624 E2E_MOCK_PORT=8924 VITE_SUPABASE_URL=http://127.0.0.1:8924 node e2e/coach-program-kopi-og-uge-3624.spec.mjs
import assert from 'node:assert/strict'
import { COACH_USER, ATHLETE_ID, WEEK_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'
const UGE2 = '50990000-0000-4000-8000-000000000002'
const s = seed()
const start = s.tables.weeks[0].start_date
s.tables.weeks.push({ id: UGE2, athlete_id: ATHLETE_ID, week_number: 2, block_name: 'Base', start_date: start })
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
let skaerm = 0
try {
  for (const tema of ['lys', 'moerk']) {
    for (const t of [...mock.table('weeks')].filter(w => w.id !== WEEK_ID && w.id !== UGE2)) mock.table('weeks').splice(mock.table('weeks').indexOf(t), 1)
    for (const t of [...mock.table('sessions')].filter(x => x.week_id !== WEEK_ID)) mock.table('sessions').splice(mock.table('sessions').indexOf(t), 1)
    for (const t of [...mock.table('exercises')].filter(e => !mock.table('sessions').some(x => x.id === e.session_id))) mock.table('exercises').splice(mock.table('exercises').indexOf(t), 1)
    mock.table('weeks').find(w => w.id === UGE2).block_name = 'Base'
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage()
    page.setDefaultNavigationTimeout(120000); page.setDefaultTimeout(60000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
    await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click(); await page.waitForTimeout(1500)
    const pasI = uge => mock.table('sessions').filter(x => x.week_id === uge)
    const antalOev = () => mock.table('exercises').length
    // 1) første indsættelse af øvelser fejler
    let afvist = 0
    await page.route('**/rest/v1/exercises*', route => { if (route.request().method() === 'POST' && afvist === 0) { afvist++; return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'syntetisk fejl' }) }) } return route.continue() })
    const oevFoer = antalOev()
    const aabnPasKopi = async () => {
      const kopi = page.getByRole('button', { name: 'Kopiér', exact: true }).first()
      await kopi.scrollIntoViewIfNeeded(); await kopi.click()
      await page.getByLabel(/Kopiér .* til uge/).first().selectOption(UGE2); await page.waitForTimeout(1200)
    }
    // pas åbnes via ugens række
    const uge1 = page.getByText('Uge 1', { exact: true }).first(); await uge1.click().catch(() => {}); await page.waitForTimeout(500)
    await aabnPasKopi()
    assert.equal(afvist, 1, 'første indsættelse blev afvist')
    assert.equal(pasI(UGE2).length, 0, `${tema}: intet halvt pas efter fejl`)
    assert.equal(antalOev(), oevFoer, `${tema}: ingen øvelser skrevet ved fejl`)
    assert.ok(await page.getByText('Passet blev ikke kopieret. Prøv igen.').first().isVisible(), 'besked om fejl vist')
    if (tema === 'lys') { await page.screenshot({ path: `${OUT_DIR}/3624-fejl-${tema}.png` }); skaerm++ }
    // 2) nyt forsøg giver ét pas med alle øvelser
    await aabnPasKopi()
    assert.equal(pasI(UGE2).length, 1, `${tema}: ét pas efter nyt forsøg, ikke to`)
    const kopi = pasI(UGE2)[0]
    const kilde = pasI(WEEK_ID).find(x => x.title === kopi.title)
    const kildeOev = mock.table('exercises').filter(e => e.session_id === kilde.id).length
    assert.equal(mock.table('exercises').filter(e => e.session_id === kopi.id).length, kildeOev, `${tema}: alle ${kildeOev} øvelser kopieret til det ene pas`)
    assert.equal(antalOev(), oevFoer + kildeOev, `${tema}: ingen ekstra øvelser`)
    // 3) ugyldigt ugenummer: besked, intet gem
    const ugerFoer = JSON.stringify(mock.table('weeks'))
    await page.getByRole('button', { name: 'Rediger', exact: true }).first().scrollIntoViewIfNeeded()
    await page.locator('[id^="week-row-"]').last().getByRole('button', { name: 'Rediger', exact: true }).first().click()
    for (const ugyldig of ['0', '-3', '1']) {
      await page.getByLabel('Uge nr.').fill(ugyldig); await page.getByRole('button', { name: 'Gem', exact: true }).first().click(); await page.waitForTimeout(500)
      assert.ok(await page.getByText('Ugenummeret skal være et helt tal fra 1 og op, som ikke er brugt.').first().isVisible(), `${tema}: besked for ${ugyldig}`)
      assert.equal(JSON.stringify(mock.table('weeks')), ugerFoer, `${tema}: intet gemt for ${ugyldig}`)
    }
    if (tema === 'lys') { await page.screenshot({ path: `${OUT_DIR}/3624-ugenummer-${tema}.png` }); skaerm++ }
    await page.getByRole('button', { name: 'Annuller', exact: true }).first().click()
    // 4) kopiér seneste uge, vælg blok bagefter
    await page.getByRole('button', { name: /Kopiér seneste uge/ }).click(); await page.waitForTimeout(1500)
    const ny = mock.table('weeks').find(w => w.id !== WEEK_ID && w.id !== UGE2)
    assert.ok(ny, `${tema}: ny uge oprettet ved kopi`)
    await page.locator(`#week-row-${ny.id}`).getByRole('button', { name: 'Rediger', exact: true }).first().click()
    await page.getByRole('textbox', { name: 'Blok', exact: true }).fill('Peak'); await page.getByRole('button', { name: 'Gem', exact: true }).first().click(); await page.waitForTimeout(800)
    assert.equal(mock.table('weeks').find(w => w.id === ny.id).block_name, 'Peak', `${tema}: blok valgt efter kopi gemt`)
    assert.equal(mock.table('weeks').find(w => w.id === ny.id).week_number, 3, `${tema}: ugenummer uændret (3)`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overløb`)
    assert.deepEqual(fejl, [], `${tema}: ingen pageerror`)
    await ctx.close()
  }
  console.log(`coach-program-kopi-og-uge-3624: OK (390 px, lys og mørk, ${skaerm} skærmbilleder)`)
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
