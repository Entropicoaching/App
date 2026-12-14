// ORDRE 4198: "Ret denne dag" aabner editoren lige under dagen med kun dagens maaltider, Gem og Fortryd.
// Maaler sidehoejden efter tryk paa "Ret denne dag" (foer: den gamle kostplan-editor nederst paa siden).
// Gem lukker editoren, og dagen viser de nye tal. Fortryd lukker uden at gemme. 390 og 1280 px.
// Koersel: E2E_VITE_PORT=5498 E2E_MOCK_PORT=8998 VITE_SUPABASE_URL=http://127.0.0.1:8998 node e2e/coach-ret-dag-ved-dagen-4198.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed as ugeSeed } from './kost-set-paa-main.spec.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'
import { FOODS } from '../src/entropi2/kostplan/foedevarer/index.mjs'
const BILLEDER = process.env.BILLED_MAPPE
const food = f => ({ id: f.id, name: f.name, preparation: 'syntetisk', basisGrams: 100,
  nutrientsPer100g: { energyKcal: 150, proteinG: 10, carbohydrateG: 15, fatG: 4 }, source: { citation: 'syntetisk fixture', verification: 'syntetisk' } })
const snap = () => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: [
  { name: 'Morgenmad', portions: [{ grams: 200, food: food(FOODS[0]) }, { grams: 50, food: food(FOODS[1]) }] },
  { name: 'Frokost', portions: [{ grams: 300, food: food(FOODS[2]) }] },
  { name: 'Aftensmad', portions: [{ grams: 400, food: food(FOODS[3]) }] }] })
function seed() {
  const s = ugeSeed()
  const nyt = snap()
  for (const v of s.tables.kostplan_v1_versions) { const { id, plan_id, version_no, effective_from, portion_guidance, basis_as_of, rationale } = v; for (const k of Object.keys(v)) delete v[k]; Object.assign(v, { id, plan_id, version_no, effective_from, portion_guidance, basis_as_of, rationale }, structuredClone(nyt)) }
  return s
}
const hoejde = p => p.evaluate(() => document.documentElement.scrollHeight)
const vite = await startVite(), browser = await launchBrowser(); const fejl = []
try {
  for (const [b, h] of [[390, 844], [1280, 800]]) {
    const s = seed(); const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
    const ctx = await browser.newContext({ viewport: { width: b, height: h }, colorScheme: 'dark' }); const p = await ctx.newPage()
    p.on('pageerror', e => fejl.push(e.message))
    try {
      await p.goto(APP_URL, { timeout: 240000 }); await p.evaluate(() => { try { localStorage.clear() } catch {} }); await p.goto(APP_URL)
      await p.locator('#athlete-auth-email').fill(COACH_USER.email); await p.locator('#athlete-auth-password').fill(COACH_USER.password)
      await p.getByRole('button', { name: 'Log ind' }).click(); await p.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
      await p.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await p.getByRole('button', { name: /Kost & mål/ }).first().click()
      await p.locator('[data-claude-week] li[data-day]').first().waitFor({ timeout: 15000 })
      const dato = await p.locator('[data-claude-week] li[data-day]').nth(4).getAttribute('data-day')
      const li = p.locator(`li[data-day="${dato}"]`)
      await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click(); await p.waitForTimeout(2500)
      const sidehoejde = await hoejde(p)
      console.log(`ret-dag-4198: ${b} px sidehoejde efter "Ret denne dag" ${sidehoejde} px`)
      // Editoren staar i dagens egen raekke og viser kun dagens fire portioner; den gamle editor er ikke aabnet.
      const panel = li.locator('[data-ret-panel]')
      await panel.waitFor({ timeout: 5000 })
      assert.equal(await p.locator('[data-ret-panel]').count(), 1, 'een editor')
      assert.equal(await panel.locator('input').count(), 4, 'kun dagens fire portioner')
      assert.equal(await p.locator('input[name="plan-date"]').count(), 0, 'den gamle kostplan-editor er ikke aabnet')
      // Foer 4198: 7732 px ved 390 px. Knappen "Flere rettelser" giver ca. 70 px (4053 px ved 1280 px).
      assert.ok(sidehoejde < 4200, `siden er kort: ${sidehoejde} px`)
      // Gem og Fortryd ses i vinduet lige efter tryk paa "Ret denne dag" (editoren rulles frem).
      for (const navn of ['Gem', 'Fortryd']) {
        const box = await panel.getByRole('button', { name: navn, exact: true }).boundingBox()
        assert.ok(box && box.y >= 0 && box.y + box.height <= h && box.height >= 44, `${navn} synlig ved ${b} px`)
      }
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `intet vandret overloeb ved ${b} px`)
      if (BILLEDER && b === 390) { mkdirSync(BILLEDER, { recursive: true }); await p.screenshot({ path: `${BILLEDER}/ret-dag-ved-dagen-390.png` }) }
      // Fortryd lukker uden at gemme.
      const foer = await li.locator('summary').textContent()
      await panel.locator('input').first().fill('999')
      await panel.getByRole('button', { name: 'Fortryd', exact: true }).click()
      assert.equal(await p.locator('[data-ret-panel]').count(), 0, 'Fortryd lukker editoren')
      assert.equal(await li.locator('summary').textContent(), foer, 'Fortryd gemmer intet')
      // Gem: 200 g bliver 400 g (+300 kcal i fixturen), editoren lukker, og dagen viser de nye tal.
      if (await li.locator('details').first().getAttribute('open') === null) await li.locator('summary').click()
      await li.getByRole('button', { name: 'Ret denne dag' }).click()
      await li.locator('[data-ret-panel] input').first().fill('400')
      await li.locator('[data-ret-panel]').getByRole('button', { name: 'Gem', exact: true }).click()
      await p.locator('[data-ret-panel]').waitFor({ state: 'detached', timeout: 15000 })
      const efter = await li.locator('summary').textContent()
      const kcal = t => Number(t.match(/· ([\d.]+) kcal/)[1].replace('.', ''))
      assert.equal(kcal(efter), kcal(foer) + 300, `dagen viser de nye tal: ${foer} -> ${efter}`)
      if (BILLEDER && b === 390) await p.screenshot({ path: `${BILLEDER}/ret-dag-efter-gem-390.png` })
      console.log(`ret-dag-4198: ${b} px OK, ${foer.trim()} -> ${efter.trim()}`)
    } finally { await ctx.close(); await mock.close() }
  }
  assert.equal(fejl.length, 0, 'sidefejl: ' + fejl.join(' | '))
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
