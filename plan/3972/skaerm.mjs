// Ordre 3972: skærmbillede af coachens kostmål med den nye ugelinje (mock, syntetisk atlet).
// Kørsel: E2E_VITE_PORT=5972 E2E_MOCK_PORT=8972 VITE_SUPABASE_URL=http://127.0.0.1:8972 E2E_HIDE_TABLES=... node plan/3972/skaerm.mjs
import { createMockSupabase } from '../../e2e/mock-supabase.mjs'
import { COACH_USER, ATHLETE_ID } from '../../e2e/fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from '../../e2e/harness.mjs'
import { seed as ugeSeed } from '../../e2e/kost-set-paa-main.spec.mjs'
const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const s = ugeSeed(); const t = s.tables
t.meal_logs = t.meal_logs.filter(r => r.athlete_id !== ATHLETE_ID)
for (const a of t.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { kcal_target: 2800, protein_target: 170 })
t.kostplan_v1_approvals = []; t.kostplan_v1_plans = []
for (const [i, k] of [[1, 2000], [2, 2700], [3, 2850]]) t.meal_logs.push({ id: `39720000-0000-4000-8000-00000000000${i}`, athlete_id: ATHLETE_ID, date: plus(s.today, -i), meal: 'Syntetisk maaltid', kcal: k, protein: 100 + i * 25, carb: 50, fat: 15, created_at: `${plus(s.today, -i)}T12:00:00Z` })
const vite = await startVite(), browser = await launchBrowser()
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
try {
  for (const [b, h] of [[390, 844], [1280, 800]]) {
    const ctx = await browser.newContext({ viewport: { width: b, height: h } }), p = await ctx.newPage()
    await p.goto(APP_URL); await p.evaluate(() => { try { localStorage.clear() } catch {} }); await p.goto(APP_URL)
    await p.locator('#athlete-auth-email').fill(COACH_USER.email); await p.locator('#athlete-auth-password').fill(COACH_USER.password)
    await p.getByRole('button', { name: 'Log ind' }).click(); await p.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await p.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await p.getByRole('button', { name: /Kost & mål/ }).first().click()
    const linje = p.locator('p', { hasText: /^(Energi|Protein) mod/ }).first(); await linje.waitFor({ timeout: 15000 })
    console.log(b, await linje.textContent())
    await p.getByRole('region', { name: 'Kostmål og vægtgrundlag' }).screenshot({ path: `plan/3972/ugelinje-${b}.png` })
    await ctx.close()
  }
} catch (e) { console.error(e); process.exitCode = 1 } finally { await mock.close(); await browser.close(); await vite.stop() }
