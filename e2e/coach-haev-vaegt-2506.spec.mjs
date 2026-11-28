// ORDRE 2506 · coachen haever en hovedloeftvaegt i naeste uge med ét tryk ("+2,5 kg" ved Anbefalet). Tre loeft efter kopi: hoejst 6 tryk (foer 8).
// Koersel: E2E_VITE_PORT=5506 E2E_MOCK_PORT=8906 VITE_SUPABASE_URL=http://127.0.0.1:8906 node e2e/coach-haev-vaegt-2506.spec.mjs
import assert from 'node:assert/strict'
import { COACH_USER, WEEK_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'
const s = seed(); const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const hoved = [['Squat', 'Dag 1 Squat', 100], ['Baenkpres', 'Dag 2 Baenk', 80], ['Dodloeft', 'Dag 3 Dodloeft', 140]]
try {
  for (const [bredde, hoejde, tema] of [[390, 844, 'lys'], [390, 844, 'moerk'], [1280, 800, 'lys'], [1280, 800, 'moerk']]) {
    for (const t of mock.table('weeks').filter(w => w.id !== WEEK_ID)) mock.table('weeks').splice(mock.table('weeks').indexOf(t), 1)
    const ctx = await browser.newContext({ viewport: { width: bredde, height: hoejde } }); const page = await ctx.newPage()
    await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email); await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
    let tryk = 0; const klik = async l => { tryk++; await l.click({ timeout: 15000 }) }
    await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click()
    await page.getByRole('button', { name: /Kopiér seneste uge/ }).click()
    await page.getByRole('button', { name: 'Rediger anbefalet vægt for Squat' }).first().waitFor({ timeout: 8000 })
    const nyUge = mock.table('weeks').find(w => w.id !== WEEK_ID)
    const nyePas = new Set(mock.table('sessions').filter(x => x.week_id === nyUge.id).map(x => x.id))
    const gamlePas = new Set(mock.table('sessions').filter(x => x.week_id === WEEK_ID).map(x => x.id))
    const vaegt = (navn, ny) => mock.table('exercises').filter(e => e.name === navn && (ny ? nyePas : gamlePas).has(e.session_id)).map(e => e.recommended_weight)
    const haev = navn => page.getByRole('button', { name: `Hæv anbefalet vægt for ${navn} med 2,5 kg` }).last()

    // Fejlet gem: vægten står uændret, og coachen ser en fejl.
    await page.route('**/rest/v1/exercises**', r => (r.request().method() === 'PATCH' ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"syntetisk fejl"}' }) : r.continue()))
    await haev('Squat').click({ timeout: 15000 })
    await page.getByText(/Vægten blev ikke gemt|Kunne ikke gemme/).first().waitFor({ timeout: 5000 })
    assert.deepEqual(vaegt('Squat', true), [100], `${bredde} ${tema}: fejlet gem ændrer intet`)
    await page.unroute('**/rest/v1/exercises**')

    // Tre hovedløft, ét pr. pas: +2,5 kg på hver; kun den åbne øvelse i den nye uge gemmes.
    for (const [navn, pas, foer] of hoved) {
      const knap = page.getByRole('button', { name: pas, exact: true }).last()
      if ((await knap.getAttribute('aria-expanded')) !== 'true') await klik(knap)
      await klik(haev(navn))
      await page.waitForFunction(([n, v]) => document.body.innerText.includes(v), [navn, String(foer + 2.5).replace('.', ',') + 'kg'], { timeout: 8000 })
      await page.waitForTimeout(400)
    }
    assert.ok(tryk <= 6, `${bredde} ${tema}: tre løft på højst 6 tryk (var ${tryk})`)
    for (const [navn, , foer] of hoved) {
      assert.deepEqual(vaegt(navn, true), [foer + 2.5], `${bredde} ${tema}: ${navn} hævet i ny uge`)
      assert.deepEqual(vaegt(navn, false), [foer], `${bredde} ${tema}: ${navn} uændret i gammel uge`)
    }
    assert.deepEqual(vaegt('Pausesquat', true), [80], 'andre øvelser uændrede')
    assert.equal(await page.getByRole('button', { name: 'Hæv anbefalet vægt for Planke med 2,5 kg' }).count(), 0, 'ingen knap ved tom vægt')
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen vandret overløb')
    console.log(`${bredde} ${tema}: ${tryk} tryk for tre løft`)
    await ctx.close()
  }
  console.log('coach-haev-vaegt-2506: OK, tre hovedløft hævet på højst 6 tryk, fejl vises ved fejlet gem (390 og 1280, lys og mørk)')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
