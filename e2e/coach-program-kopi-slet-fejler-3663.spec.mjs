// ORDRE 3663 · kopi af pas hvor både øvelsesindsættelsen og oprydningen fejler (coachen får besked, nyt forsøg fylder samme pas), og ugyldigt ugenummer i Ny uge.
// Koersel: E2E_VITE_PORT=5663 E2E_MOCK_PORT=8963 VITE_SUPABASE_URL=http://127.0.0.1:8924 node e2e/coach-program-kopi-slet-fejler-3663.spec.mjs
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
    // 1) øvelsesindsættelsen fejler og sletningen af det nye pas fejler også
    let oevAfvist = 0, sletAfvist = 0, sletAktiv = true
    await page.route('**/rest/v1/exercises*', route => { if (route.request().method() === 'POST' && oevAfvist === 0) { oevAfvist++; return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'syntetisk fejl' }) }) } return route.continue() })
    await page.route('**/rest/v1/sessions*', route => { if (route.request().method() === 'DELETE' && sletAktiv) { sletAfvist++; return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'syntetisk fejl' }) }) } return route.continue() })
    const oevFoer = antalOev()
    const aabnPasKopi = async () => {
      const kopi = page.getByRole('button', { name: 'Kopiér', exact: true }).first()
      await kopi.scrollIntoViewIfNeeded(); await kopi.click()
      await page.getByLabel(/Kopiér .* til uge/).first().selectOption(UGE2); await page.waitForTimeout(1200)
    }
    const uge1 = page.getByText('Uge 1', { exact: true }).first(); await uge1.click().catch(() => {}); await page.waitForTimeout(500)
    await aabnPasKopi()
    assert.equal(oevAfvist, 1, `${tema}: indsættelsen blev afvist`)
    assert.equal(sletAfvist, 1, `${tema}: sletningen blev afvist`)
    assert.ok(await page.getByText('Passet blev kun oprettet uden øvelser. Prøv igen, så fyldes samme pas.').first().isVisible(), `${tema}: coachen får besked om halvt pas`)
    assert.equal(antalOev(), oevFoer, `${tema}: ingen øvelser skrevet ved fejl`)
    assert.equal(pasI(UGE2).length, 1, `${tema}: det halve pas er tilbage, og coachen er advaret`)
    if (tema === 'lys') { await page.screenshot({ path: `${OUT_DIR}/3663-kopi-slet-fejler-${tema}.png` }); skaerm++ }
    // 2) nyt forsøg fylder samme pas, intet nyt pas
    const halvtId = pasI(UGE2)[0].id
    sletAktiv = false
    // vælgeren står stadig åben med uge 2 valgt (samme værdi udløser ikke nyt valg): coachen lukker den og åbner kopi på samme pas igen
    await page.getByRole('button', { name: 'Annuller kopiering af træning' }).first().click()
    await aabnPasKopi()
    assert.equal(pasI(UGE2).length, 1, `${tema}: stadig ét pas efter nyt forsøg ${JSON.stringify(pasI(UGE2).map(x => [x.id, x.title, mock.table('exercises').filter(e => e.session_id === x.id).length]))} halvt ${halvtId} kilder ${JSON.stringify(pasI(WEEK_ID).map(x => [x.id, x.title]))}`)
    assert.equal(pasI(UGE2)[0].id, halvtId, `${tema}: samme pas fyldt`)
    const kilde = pasI(WEEK_ID).find(x => x.title === pasI(UGE2)[0].title)
    const kildeOev = mock.table('exercises').filter(e => e.session_id === kilde.id).length
    assert.ok(kildeOev > 0, `${tema}: kilden har øvelser`)
    assert.equal(mock.table('exercises').filter(e => e.session_id === halvtId).length, kildeOev, `${tema}: alle ${kildeOev} øvelser i det ene pas`)
    assert.equal(antalOev(), oevFoer + kildeOev, `${tema}: ingen ekstra øvelser`)
    // 3) Ny uge med ugyldigt ugenummer: besked, intet gem
    const ugerFoer = JSON.stringify(mock.table('weeks'))
    await page.getByRole('button', { name: '+ Ny uge' }).click()
    for (const ugyldig of ['0', '-3', '1', '2', '1.5']) {
      await page.getByLabel('Uge nr.').fill(ugyldig); await page.getByRole('button', { name: 'Tilføj uge', exact: true }).click(); await page.waitForTimeout(500)
      assert.ok(await page.getByText('Ugenummeret skal være et helt tal fra 1 og op, som ikke er brugt.').first().isVisible(), `${tema}: besked for ${ugyldig}`)
      assert.equal(JSON.stringify(mock.table('weeks')), ugerFoer, `${tema}: intet gemt for ${ugyldig}`)
    }
    if (tema === 'lys') { await page.screenshot({ path: `${OUT_DIR}/3663-ny-uge-ugenummer-${tema}.png` }); skaerm++ }
    // 4) gyldigt ugenummer gemmes
    await page.getByLabel('Uge nr.').fill('9'); await page.getByRole('button', { name: 'Tilføj uge', exact: true }).click(); await page.waitForTimeout(1000)
    assert.ok(mock.table('weeks').some(w => w.week_number === 9 && w.athlete_id === ATHLETE_ID), `${tema}: uge 9 gemt`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${tema}: ingen vandret overløb`)
    assert.deepEqual(fejl, [], `${tema}: ingen pageerror`)
    await ctx.close()
  }
  console.log(`coach-program-kopi-slet-fejler-3663: OK (390 px, lys og mørk, ${skaerm} skærmbilleder)`)
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
