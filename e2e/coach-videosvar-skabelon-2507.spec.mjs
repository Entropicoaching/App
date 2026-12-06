// ORDRE 2507: coachens skabeloner til videosvar maalt i tryk og felter. Med skabelon: ét tryk fylder Atletens fokus.
// Uden skabeloner i coachens bibliotek vises intet. Mock, syntetiske atleter, 390 og 1280.
// Koersel: E2E_VITE_PORT=5507 E2E_MOCK_PORT=8907 VITE_SUPABASE_URL=http://127.0.0.1:8907 node e2e/coach-videosvar-skabelon-2507.spec.mjs [lys|moerk] [390|1280]
import assert from 'node:assert/strict'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-videosvar-maal-2497.mjs'

const navn = process.argv[2] || 'lys'; const bredde = Number(process.argv[3] || 390)
const SKABELON = { name: 'Dybde', text: '{atlet}: hold samme dybde hele vejen ned.' }
const s = seed(); const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(); const browser = await launchBrowser()
async function kør(medSkabelon) {
  const ctx = await browser.newContext({ viewport: { width: bredde, height: bredde === 390 ? 844 : 800 }, colorScheme: navn === 'lys' ? 'light' : 'dark', hasTouch: bredde === 390, isMobile: bredde === 390 })
  if (medSkabelon) await ctx.addInitScript(([k, v]) => localStorage.setItem(k, v), [`entropi_coach_message_templates_v1:${encodeURIComponent(COACH_USER.id)}`, JSON.stringify([SKABELON])])
  const p = await ctx.newPage(); const fejl = []; p.on('pageerror', e => fejl.push(e.message))
  await p.goto(APP_URL); await p.locator('#athlete-auth-email').fill(COACH_USER.email); await p.locator('#athlete-auth-password').fill(COACH_USER.password)
  await p.getByRole('button', { name: 'Log ind' }).click(); await p.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
  const opg = p.getByRole('button', { name: /Video venter på feedback/ }); await opg.first().waitFor({ timeout: 15000 })
  let tryk = 0, felter = 0; const klik = async l => { await l.click({ timeout: 15000 }); tryk++ }
  await klik(opg.first()); const d = p.getByRole('dialog'); await d.waitFor({ timeout: 10000 })
  const knap = d.getByRole('button', { name: SKABELON.name, exact: true })
  const synlig = await knap.count()
  const fokus = d.locator('label', { hasText: 'Atletens fokus' }).locator('textarea')
  let fokusEfterTryk = ''
  if (medSkabelon && synlig) { await klik(knap); await p.waitForTimeout(500); fokusEfterTryk = await fokus.inputValue() }
  for (const [l, v] of [['Det fungerer', 'god dybde'], ['Atletens fokus', 'bryst op'], ['Næste gang', 'pres gulvet']]) {
    if (medSkabelon && synlig && l === 'Atletens fokus') continue
    await d.getByLabel(l, { exact: true }).first().fill(v); felter++
  }
  await p.waitForFunction(() => [...document.querySelectorAll('[role=dialog] button')].some(b => /Gem, godkend og del/.test(b.textContent) && !b.disabled), null, { timeout: 10000 })
  await klik(d.getByRole('button', { name: /Gem, godkend og del feedback/ })); await p.waitForTimeout(1000)
  const overloeb = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  await ctx.close(); return { medSkabelon, synlig, tryk, felter, fokusEfterTryk, overloeb, fejl }
}
try {
  const uden = await kør(false); const med = await kør(true)
  console.log(JSON.stringify({ navn, bredde, uden, med }))
  assert.equal(uden.synlig, 0, 'uden skabeloner vises ingen skabelonknap')
  assert.equal(med.synlig, 1, 'skabelonen er valgbar fra videosvaret')
  assert.match(med.fokusEfterTryk, /^Syntetisk \d: hold samme dybde hele vejen ned\.$/, 'ét tryk fylder Atletens fokus med atletens navn')
  assert.ok(med.fokusEfterTryk.includes('hold samme dybde'), 'skabelonteksten står i fokus')
  assert.equal(med.felter, uden.felter - 1, 'ét felt mindre at skrive')
  assert.equal(med.tryk, uden.tryk + 1, 'ét tryk for skabelonen')
  assert.deepEqual([...uden.fejl, ...med.fejl], [], 'browserfejl'); assert.equal(uden.overloeb || med.overloeb, false, 'vandret overløb')
  console.log(`GROEN (${navn} ${bredde})`)
} catch (e) { console.error('FEJL:', e.message); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
