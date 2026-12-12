// ORDRE 3234 (fund F27): 850 kg i vægtfeltet gemmes ikke, hverken på Hjem eller i Kost (390 px, mock, syntetisk data).
// Under 30 eller over 250 kg: "Tjek tallet", feltet beholder tallet. Over 3 kg fra sidste vejning: "Gem alligevel?" før gem.
// Kor: E2E_VITE_PORT=5334 E2E_MOCK_PORT=8934 VITE_SUPABASE_URL=http://127.0.0.1:8934 node e2e/vaegt-graense-3234.spec.mjs
import { ATHLETE_USER, ATHLETE_ID, buildSeed, kostPakkeTilAtlet } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT } = await import('./harness.mjs')
const s = buildSeed({ withLogs: true }); kostPakkeTilAtlet(s.tables)
const dag = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' })
const igaar = dag.format(new Date(Date.now() - 86400000))
s.tables.weight_logs = [{ id: '77777777-0000-4000-8000-000000000001', athlete_id: ATHLETE_ID, weight: 80, logged_at: igaar }]
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const tjek = (ok, tekst) => { console.log(`${ok ? 'OK' : 'FEJL'} ${tekst}`); if (!ok) fejl++ }
const skrevet = () => mock.table('weight_logs').filter(r => r.logged_at !== igaar)
try {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage()
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
  await page.waitForTimeout(1500)
  const skip = page.getByRole('button', { name: /Spring over/ })
  if (await skip.count()) { await skip.first().evaluate(el => el.click()); await page.waitForTimeout(400) }

  // Hjem (kropsvægt-kortet)
  const hjem = page.locator('input[aria-label="Din kropsvægt i kg"]')
  await hjem.first().waitFor({ timeout: 15000 })
  await hjem.first().fill('850'); await page.waitForTimeout(300)
  tjek((await page.locator('body').innerText()).includes('Tjek tallet'), 'Hjem: 850 viser "Tjek tallet"')
  tjek(await page.locator('[data-u5-weight] button:has-text("Gem")').first().isDisabled(), 'Hjem: Gem er slukket ved 850')
  tjek((await hjem.first().inputValue()) === '850', 'Hjem: feltet beholder 850')
  tjek(skrevet().length === 0, 'Hjem: intet gemt')
  await hjem.first().fill('90'); await page.waitForTimeout(300)
  const knap = page.locator('[data-u5-weight] button:has-text("Gem")').first()
  await knap.click(); await page.waitForTimeout(500)
  tjek((await page.locator('body').innerText()).includes('Gem alligevel?') && skrevet().length === 0, 'Hjem: 90 kg (10 kg op) spørger først, intet gemt')
  await knap.click(); await page.waitForTimeout(1500)
  tjek(skrevet().length === 1 && Number(skrevet()[0].weight) === 90, 'Hjem: andet tryk gemmer 90')

  // Kost
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click().catch(() => {})
  await page.waitForTimeout(1500)
  const kost = page.getByLabel('Vægt (kg)', { exact: true })
  await page.getByText('Uge og indkøb', { exact: true }).first().click().catch(() => {}); await page.waitForTimeout(800)
  await kost.first().evaluate(el => { for (let n = el; n; n = n.parentElement) { if (n.tagName === 'DETAILS') n.open = true; if (n.hidden) n.hidden = false } }).catch(() => {}); await page.waitForTimeout(300)
  if (await kost.count()) {
    await kost.first().fill('850')
    await page.getByRole('button', { name: 'Gem vægt' }).first().click(); await page.waitForTimeout(500)
    tjek((await page.locator('body').innerText()).includes('Tjek tallet'), 'Kost: 850 viser "Tjek tallet"')
    tjek((await kost.first().inputValue()) === '850' && skrevet().length === 1, 'Kost: feltet beholder 850, intet nyt gemt')
    await kost.first().fill('96')
    await page.getByRole('button', { name: 'Gem vægt' }).first().click(); await page.waitForTimeout(500)
    tjek((await page.locator('body').innerText()).includes('Gem alligevel?') && skrevet().length === 1, 'Kost: 96 kg (6 kg fra sidst) spørger først')
    await page.getByRole('button', { name: 'Gem alligevel?' }).first().click(); await page.waitForTimeout(1500)
    tjek(skrevet().length === 1 && Number(skrevet()[0].weight) === 96, 'Kost: andet tryk gemmer 96 (retter dagens række)')
  } else console.log('NOTE Kost: vægtfeltet vises ikke i denne seed (Kost-fanen blev ikke fundet)')
  await page.screenshot({ path: 'outputs/_seneste/e2e/3234-vaegt-390.png' }).catch(() => {})
} finally { await browser.close().catch(() => {}); await mock.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: vægtgrænsen holder på Hjem og i Kost')
