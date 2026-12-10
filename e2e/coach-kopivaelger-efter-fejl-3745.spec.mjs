// ORDRE 3745 · coachens kopivaelger efter fejl: foerste kopi af et pas fejler (mock), coachen vaelger samme uge igen, kopien lander én gang, atleten ser den.
// Syntetisk coach og atlet, mock (ingen RLS), Chromium, 390 px lys og moerk. Appen er ikke rettet her; kun denne spec er ny.
// Koersel: E2E_VITE_PORT=5745 E2E_MOCK_PORT=8745 VITE_SUPABASE_URL=http://127.0.0.1:8745 node e2e/coach-kopivaelger-efter-fejl-3745.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID, WEEK_ID, SESSION_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const UD = process.env.E2E_3745_OUT || OUT_DIR
const NY_UGE = '44444444-4444-4444-8444-444444444445'
const TITEL = 'Dag 1 — Squat'

function seed() {
  const s = buildSeed()
  const uge1 = s.tables.weeks[0]
  const forrige = new Date(uge1.start_date + 'T00:00:00Z'); forrige.setUTCDate(forrige.getUTCDate() - 7)
  s.tables.weeks = [
    { ...uge1, start_date: forrige.toISOString().slice(0, 10) },
    { id: NY_UGE, athlete_id: ATHLETE_ID, week_number: 2, block_name: 'Base', start_date: uge1.start_date },
  ]
  return s
}

async function login(page, user) {
  await page.goto(APP_URL); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function koer(bredde, tema) {
  const s = seed()
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const ctx = await browser.newContext({ viewport: { width: bredde, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
    const page = await ctx.newPage(); page.setDefaultNavigationTimeout(120000)
    page.on('pageerror', e => fejl.push(e.message))
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) fejl.push(m.text()) })
    await login(page, COACH_USER)
    await page.locator('[data-coach-idag]').waitFor({ timeout: 30000 })
    await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
    await page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click()

    // Uge 1 åbnes, passet findes, og Kopiér åbner vælgeren.
    const uge1 = page.locator('span[role="button"][aria-expanded]').filter({ hasText: /^Uge 1$/ })
    await uge1.waitFor({ timeout: 40000 })
    if ((await uge1.getAttribute('aria-expanded')) !== 'true') await uge1.click()
    const pas = page.getByText(TITEL, { exact: true }).first()
    await pas.waitFor({ timeout: 20000 })
    await page.getByRole('button', { name: 'Kopiér', exact: true }).first().click({ timeout: 15000 })
    const vaelger = page.getByLabel(`Kopiér ${TITEL} til uge`)
    await vaelger.waitFor({ timeout: 10000 })

    // 1. forsøg: oprettelsen af passet fejler (HTTP 500 fra mocken). Coachen ser en dansk besked, intet er skrevet.
    let kaldPaaPas = 0
    await page.route('**/rest/v1/sessions**', r => {
      if (r.request().method() === 'POST') { kaldPaaPas++; return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"row-level security violation"}' }) }
      return r.continue()
    })
    await vaelger.selectOption({ value: NY_UGE })
    await page.getByText(/kunne ikke|ikke gemt|mangler|Prøv igen/i).first().waitFor({ timeout: 8000 })
    assert.equal(kaldPaaPas, 1, 'første valg sender ét kald')
    assert.equal(mock.table('sessions').filter(x => x.week_id === NY_UGE).length, 0, 'fejlet kopi skriver intet')
    const synlig = await page.locator('body').innerText()
    assert.doesNotMatch(synlig, /row-level|security violation/i, 'ingen rå engelsk fejltekst hos coachen')
    await page.screenshot({ path: join(UD, `kopivaelger-efter-fejl-${bredde}-${tema}.png`), fullPage: false })

    // 3694: vælgeren viser pladsholderen igen, så samme uge kan vælges en gang til.
    assert.equal(await vaelger.inputValue(), '', 'vælgeren er nulstillet efter fejlen')
    await page.unroute('**/rest/v1/sessions**')

    // 2. forsøg: samme uge vælges igen, og kopien lander én gang.
    await vaelger.selectOption({ value: NY_UGE })
    await page.waitForFunction(() => !document.querySelector('select[aria-label^="Kopiér"][aria-label$="til uge"]'), null, { timeout: 15000 })
    const nye = mock.table('sessions').filter(x => x.week_id === NY_UGE)
    assert.equal(nye.length, 1, 'kopien lander præcis én gang')
    assert.equal(nye[0].title, TITEL)
    const kildeOevelser = mock.table('exercises').filter(e => e.session_id === SESSION_ID)
    const nyeOevelser = mock.table('exercises').filter(e => e.session_id === nye[0].id)
    assert.equal(nyeOevelser.length, kildeOevelser.length, 'alle øvelser er med i kopien')
    assert.equal(mock.table('sessions').filter(x => x.week_id === WEEK_ID).length, 1, 'kilden er urørt')
    const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(bred <= 0, `ingen vandret scroll hos coachen, fandt ${bred}px`)
    await ctx.close()

    // Atleten ser kopien: egen session, uge 2 er indeværende uge og passet ligger på dagens ugedag.
    const actx = await browser.newContext({ viewport: { width: bredde, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
    const atlet = await actx.newPage(); atlet.setDefaultNavigationTimeout(120000)
    atlet.on('pageerror', e => fejl.push(e.message))
    await login(atlet, ATHLETE_USER)
    await atlet.getByText(TITEL, { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 30000 })
    if (tema === 'moerk') await atlet.screenshot({ path: join(UD, `kopivaelger-atlet-${bredde}-${tema}.png`), fullPage: false })
    const abred = await atlet.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(abred <= 0, `ingen vandret scroll hos atleten, fandt ${abred}px`)
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
    console.log(`GRØN: ${bredde} px ${tema} · første kopi fejler, valget nulstilles, andet valg kopierer én gang (${nyeOevelser.length} øvelser), atleten ser passet`)
    await actx.close()
  } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
}

async function main() {
  try { for (const tema of ['lys', 'moerk']) await koer(390, tema) }
  catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
}
main()
