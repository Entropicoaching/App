// ORDRE 4395 (Marc 17. dec.: "hvis en atlet har kost tilknyttet, vil jeg gerne have at der er en knap under se dagens pas,
// hvor man hurtigt kan klikke ind på kost fanen"). Mock, syntetiske data, 390 × 844.
// 1. Med godkendt kostplan i dag: "Se dagens kost" står lige under "Start dagens pas" i samme stil og størrelse; ét tryk åbner Kost i dag.
// 2. Uden kostplan: knappen står ikke, og pasknappen står som før.
// Kør: E2E_VITE_PORT=5395 E2E_MOCK_PORT=8395 VITE_SUPABASE_URL=http://127.0.0.1:8395 node e2e/hjem-kost-knap-4395.spec.mjs [foer|efter]
// E2E_SKAERM_DIR=<mappe> gemmer skærmbillederne der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, buildSeed } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })
const fase = process.argv[2] === 'foer' ? 'foer' : 'efter'

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

function udenKost() {
  const s = buildSeed({ withLogs: false })
  for (const name of ['kostplan_v1_plans', 'kostplan_v1_versions', 'kostplan_v1_approvals']) s.tables[name] = []
  return s
}

async function hjem(browser, s, navn, tjek) {
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    const pas = page.locator('[data-u9-pas] [data-pas-start]').first()
    await pas.waitFor({ state: 'visible', timeout: 30000 })
    kraev(/Start (dagens|næste) pas/.test(await pas.innerText()), `${navn}: pasknappen står (${await pas.innerText()})`)
    await page.waitForTimeout(2500)
    await page.screenshot({ path: join(DIR, `${fase}-${navn}-390.png`), fullPage: false })
    await tjek(page, pas)
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${navn}: ingen sidelæns rulning`)
    kraev(sidefejl.length === 0, `${navn}: ingen sidefejl ${sidefejl.join(' | ')}`)
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
}

const vite = await startVite(); const browser = await launchBrowser()
try {
  await hjem(browser, kostSeed(), 'med-kostplan', async (page, pas) => {
    const knap = page.locator('[data-u9-pas] [data-hjem-kost-knap]')
    kraev(await knap.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false), 'med kostplan: "Se dagens kost" står')
    if (!await knap.count()) return
    kraev((await knap.innerText()).trim() === 'Se dagens kost', 'knappen hedder "Se dagens kost"')
    const [a, b] = [await pas.boundingBox(), await knap.boundingBox()]
    kraev(b.y > a.y + a.height && b.y - (a.y + a.height) <= 12, `lige under pasknappen (afstand ${Math.round(b.y - a.y - a.height)} px)`)
    kraev(Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1, `samme størrelse (${a.width}×${a.height} og ${b.width}×${b.height})`)
    const stil = el => el.evaluate(e => { const c = getComputedStyle(e); return [c.backgroundColor, c.color, c.fontSize, c.fontFamily, c.borderRadius].join('|') })
    kraev(await stil(pas) === await stil(knap), `samme stil (${await stil(knap)})`)
    kraev(b.y + b.height < 844 - 60, 'ses uden at scrolle')
    await knap.click()
    const kost = page.getByRole('region', { name: 'Kost i dag' })
    kraev(await kost.waitFor({ state: 'visible', timeout: 20000 }).then(() => true, () => false), 'ét tryk åbner Kost i dag')
    await page.waitForTimeout(1000)
    await page.screenshot({ path: join(DIR, `${fase}-kost-efter-tryk-390.png`), fullPage: false })
  })
  await hjem(browser, udenKost(), 'uden-kostplan', async page => {
    kraev(await page.locator('[data-hjem-kost-knap]').count() === 0, 'uden kostplan: ingen "Se dagens kost"')
    kraev(!/Se dagens kost/.test(await page.locator('main').first().innerText()), 'uden kostplan: teksten står ingen steder')
  })
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: hjem kost knap 4395')
