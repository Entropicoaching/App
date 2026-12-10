// ORDRE 3707: atleten logger vaegt i Kost, retter den samme dag (ingen dublet), og coachen ser den rettede vaegt efter genindlaesning.
// Mock, syntetisk "Testatlet", 390x844, lys og moerk, hoejst 3 skaermbilleder.
// Koersel: E2E_VITE_PORT=5707 E2E_MOCK_PORT=8707 VITE_SUPABASE_URL=http://127.0.0.1:8707 node e2e/vaegt-log-ret-coach-3707.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { ATHLETE_USER, COACH_USER, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const flad = t => t.replace(/\s+/g, ' ').trim()
const idag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())

async function kontekst(browser, tema) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: tema === 'lys' ? 'light' : 'dark' })
  const fejl = [], page = await ctx.newPage(); page.setDefaultTimeout(20000)
  page.on('pageerror', e => fejl.push(e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL, { timeout: 90000 }); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL)
  return { ctx, page, fejl }
}
async function logind(page, bruger) {
  await page.locator('#athlete-auth-email').fill(bruger.email); await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}
async function gemVaegt(page, tal) {
  const kort = page.getByRole('region', { name: 'Kost i dag' }); await kort.waitFor({ state: 'visible' })
  await kort.locator('[data-kost-i-dag-vaegt]').waitFor()
  await kort.getByLabel('Vægt i kg').fill(tal)
  await kort.getByRole('button', { name: 'Gem vægt' }).click()
  await page.waitForFunction(t => (document.querySelector('[data-kost-i-dag-vaegt]')?.textContent || '').includes(`Vægt: ${t} kg`), tal, { timeout: 15000 })
}

const seed = buildSeed(); kostPakkeTilAtlet(seed.tables)
const vite = await startVite(), browser = await launchBrowser()
try {
  for (const tema of ['lys', 'moerk']) {
    const s = structuredClone(seed); s.tables.weight_logs = []
    const mock = createMockSupabase({ users: s.users, tables: s.tables }); await mock.listen(MOCK_PORT)
    try {
      // Atleten logger 81,6 og retter til 80,9 samme dag.
      const a = await kontekst(browser, tema)
      await logind(a.page, ATHLETE_USER)
      await a.page.getByRole('button', { name: 'Kost', exact: true }).first().click()
      await gemVaegt(a.page, '81,6')
      assert.equal(mock.table('weight_logs').length, 1, `en vejning efter logning (${tema})`)
      await gemVaegt(a.page, '80,9')
      const rk = mock.table('weight_logs')
      assert.equal(rk.length, 1, `ingen dublet efter rettelse (${tema}): ${JSON.stringify(rk)}`)
      assert.ok(Math.abs(Number(rk[0].weight) - 80.9) < 0.01 && rk[0].logged_at === idag, `raekken er rettet til 80,9 i dag (${tema}): ${JSON.stringify(rk)}`)
      assert.ok(await a.page.evaluate(() => document.documentElement.scrollWidth <= 391), `vandret scroll hos atleten (${tema})`)
      if (tema === 'lys') await a.page.screenshot({ path: join(OUT_DIR, 'vaegt-3707-atlet-lys-390.png') })
      assert.deepEqual(a.fejl, [], `browserfejl hos atleten (${tema})`)
      await a.ctx.close()

      // Coachen logger ind, ser den rettede vaegt, genindlaeser og ser den igen.
      const c = await kontekst(browser, tema)
      await logind(c.page, COACH_USER)
      await c.page.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
      const aabn = async () => {
        await c.page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).click({ timeout: 15000 })
        await c.page.getByRole('button', { name: /Kost & mål/ }).first().click({ timeout: 15000 })
        const region = c.page.getByRole('region', { name: 'Kostmål og vægtgrundlag' }); await region.waitFor()
        await c.page.waitForFunction(() => /Seneste vejning/.test(document.querySelector('[data-entropi2-kost-maal]')?.textContent || ''), null, { timeout: 20000 })
        return flad(await region.innerText())
      }
      for (const runde of ['foer genindlaesning', 'efter genindlaesning']) {
        if (runde.startsWith('efter')) { await c.page.reload(); await c.page.locator('[data-coach-idag]').waitFor({ timeout: 20000 }) }
        const t = await aabn()
        assert.ok(t.includes('Seneste vejning 80,9 kg'), `coachen ser 80,9 ${runde} (${tema}): ${t.slice(0, 300)}`)
        assert.ok(!t.includes('81,6'), `den gamle 81,6 er vaek ${runde} (${tema})`)
      }
      assert.ok(await c.page.evaluate(() => document.documentElement.scrollWidth <= 391), `vandret scroll hos coachen (${tema})`)
      await c.page.screenshot({ path: join(OUT_DIR, `vaegt-3707-coach-${tema}-390.png`) })
      assert.deepEqual(c.fejl, [], `browserfejl hos coachen (${tema})`)
      await c.ctx.close()
      console.log(`GROEN: ${tema} ved 390 px, en raekke, coachen ser 80,9`)
    } finally { await mock.close?.() }
  }
} finally { await browser.close(); await vite.stop() }
console.log('vaegt-log-ret-coach-3707: PASS')
process.exit(0)
