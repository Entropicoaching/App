// ORDRE 3577: atleten vejer sig to dage og retter dagens vejning; coachen ser snit og kostmaal. Mock, syntetiske data, 390 px lys og moerk.
// Mocken fejler laesningen af weight_logs én gang: der maa ikke komme en dublet.
// Koersel: E2E_VITE_PORT=5577 E2E_MOCK_PORT=8577 VITE_SUPABASE_URL=http://127.0.0.1:8577 node e2e/vaegt-atlet-coach-3577.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER, ATHLETE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }
const flad = t => t.replace(/\s+/g, ' ').trim()
const DAG1 = new Date('2026-12-07T09:00:00+01:00')
const DAG2 = new Date('2026-12-08T09:00:00+01:00')
const ymd = d => d.toISOString().slice(0, 10)

async function nyKontekst(browser, tema, nu) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
  await ctx.addInitScript(({ id }) => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID })
  const page = await ctx.newPage(); page.setDefaultTimeout(12000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.clock.setFixedTime(nu)
  return { ctx, page, fejl }
}

async function log(page, bruger, ventPaa) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(bruger.email)
  await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.locator(ventPaa).first().waitFor({ state: 'visible', timeout: 25000 })
  await page.waitForTimeout(1500)
}

async function vejHjem(page, kg) {
  const felt = page.getByLabel('Din kropsvægt i kg')
  await felt.fill(kg)
  await page.getByRole('button', { name: /^Gem/ }).first().click()
  await page.waitForFunction(() => !document.querySelector('input[aria-label="Din kropsvægt i kg"]') || document.querySelector('input[aria-label="Din kropsvægt i kg"]').value === '' || true, null, { timeout: 5000 })
  await page.waitForTimeout(2500)
}

async function main() {
  const vite = await startVite(), browser = await launchBrowser()
  const maal = []
  try {
    for (const tema of ['lys', 'moerk']) {
      const seed = buildSeed({ now: DAG1 })
      seed.tables.weight_logs = []
      kostPakkeTilAtlet(seed.tables, { now: DAG1 })
      Object.assign(seed.tables.athletes[0], { goal: 'cut', kcal_target: 2600, protein_target: 180 })
      const mock = createMockSupabase(seed); await mock.listen(MOCK_PORT)
      const fejlNet = () => fetch(`http://127.0.0.1:${MOCK_PORT}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pathPrefix: '/rest/v1/weight_logs', method: 'GET', mode: '500', times: 1 }) })
      try {
        // Dag 1: første vejning.
        let k = await nyKontekst(browser, tema, DAG1)
        await log(k.page, ATHLETE_USER, '[data-u5-today]')
        await vejHjem(k.page, '82,0')
        console.log(`DAG1 ${tema}: ${JSON.stringify(mock.table('weight_logs').map(r => [r.logged_at, r.weight]))}`)
        krav(mock.table('weight_logs').length === 1, `${tema}: dag 1 skal give én række`)
        await k.ctx.close()

        // Dag 2: læsningen af vægtloggen fejler én gang ved åbning; atleten vejer og retter samme dag.
        await fejlNet()
        k = await nyKontekst(browser, tema, DAG2)
        await log(k.page, ATHLETE_USER, '[data-u5-today]')
        await vejHjem(k.page, '81,0')
        // Retter dagens vejning i Kost i dag.
        if (process.env.DUMP) console.log('KNAPPER', JSON.stringify(await k.page.locator('button').evaluateAll(l => l.map(b => (b.getAttribute('aria-label') || b.innerText || '').trim()).filter(Boolean))))
        await k.page.getByRole('button', { name: 'Kost', exact: true }).first().click()
        const kostFelt = k.page.getByLabel('Vægt i kg')
        await kostFelt.waitFor({ timeout: 20000 })
        await kostFelt.fill('80,6')
        await k.page.getByRole('button', { name: /^Gem vægt/ }).click()
        await k.page.waitForTimeout(3000)
        const raekker = mock.table('weight_logs')
        console.log(`DAG2 ${tema}: ${JSON.stringify(raekker.map(r => [r.logged_at, r.weight]))}`)
        const dag2 = raekker.filter(r => String(r.logged_at).slice(0, 10) === ymd(DAG2))
        krav(dag2.length === 1, `${tema}: dagens vejning må ikke blive en dublet (${dag2.length} rækker)`)
        krav(dag2.length === 1 && Math.abs(Number(dag2[0].weight) - 80.6) < 0.01, `${tema}: dagens vejning skal rettes til 80,6 (${JSON.stringify(dag2)})`)
        krav(raekker.length === 2, `${tema}: to dage giver to rækker (${raekker.length})`)
        krav(!k.fejl.length, `${tema}: browserfejl ${k.fejl.join(' | ')}`)
        if (tema === 'lys') await k.page.screenshot({ path: join(OUT_DIR, 'vaegt-atlet-3577-lys-390.png') })
        await k.ctx.close()
        maal.push({ tema, dag2: dag2.map(r => r.weight) })

        // Coachen: snit og kostmaal.
        k = await nyKontekst(browser, tema, DAG2)
        await log(k.page, COACH_USER, '[data-coach-idag]')
        await k.page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).click({ timeout: 15000 })
        await k.page.getByRole('button', { name: /Kost & mål/ }).first().click({ timeout: 15000 })
        const region = k.page.getByRole('region', { name: 'Kostmål og vægtgrundlag' })
        await region.waitFor({ timeout: 20000 })
        const tekst = flad(await region.innerText())
        console.log(`COACH ${tema}: ${tekst.slice(0, 300)}`)
        krav(/2600|2\.600/.test(tekst) && /180/.test(tekst), `${tema}: coachen skal se kostmål 2600 kcal og 180 g protein: ${tekst}`)
        krav(/80,6 kg/.test(tekst), `${tema}: coachen skal se et vægttal/snit: ${tekst}`)
        const scroll = await k.page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth])
        krav(scroll[0] <= scroll[1], `${tema}: vandret scroll ${scroll}`)
        krav(!k.fejl.length, `${tema}: coach browserfejl ${k.fejl.join(' | ')}`)
        if (tema === 'moerk') await k.page.screenshot({ path: join(OUT_DIR, 'vaegt-coach-3577-moerk-390.png') })
        await k.ctx.close()
      } finally { await mock.close?.().catch?.(() => {}) }
    }
    console.log('vaegt-atlet-coach-3577: PASS', JSON.stringify(maal))
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
}
main()
