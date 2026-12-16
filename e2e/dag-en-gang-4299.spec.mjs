// ORDRE 4299: dagen står én gang i enkel visning på Hjem ved 390 × 844 (mock, syntetiske data).
// Marc 15. dec.: "alt det første over er stadig lidt forvirrende i sær når den samme ting opstår 2 gnge".
// Før stod dagen fire steder i første skærm: topbjælkens dato, overskriften "I dag", kortets "Onsdag · ..." og mærket "I dag".
// 1. Træningsdag: dagens navn eller dato står ét sted i første skærm (topbjælken), og dagens pas med "Pas lavet" står der stadig.
// 2. Ét tryk på "Pas lavet" starter stadig gemningen af dagens pas (Fortryd står), og Fortryd gemmer intet.
// Kør: E2E_VITE_PORT=5299 E2E_MOCK_PORT=8299 VITE_SUPABASE_URL=http://127.0.0.1:8299 node e2e/dag-en-gang-4299.spec.mjs [foer|efter]
// E2E_SKAERM_DIR=<mappe> gemmer skærmbilledet der i stedet for outputs/_seneste/e2e.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { ATHLETE_ID, ATHLETE_USER, SESSION_ID, buildSeed } from './fixtures.mjs'

const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const DIR = process.env.E2E_SKAERM_DIR || OUT_DIR
mkdirSync(DIR, { recursive: true })
const fase = process.argv[2] === 'foer' ? 'foer' : 'efter'

let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }

function seed() {
  const s = buildSeed({ withLogs: false })
  s.tables.weeks[0].coach_note = 'Hold teknikken ren i squat. Skriv til mig, hvis knæet driller.'
  return s
}

// Tekststeder i første skærm (over bundmenuen), der nævner dagen: "I dag", dagens ugedag (lang eller kort) eller datoen.
const dagSteder = page => page.evaluate(() => {
  const nu = new Date()
  const lang = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'][nu.getDay()]
  const md = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'][nu.getMonth()]
  const re = new RegExp(`(^|[^a-zæøå])(i dag|${lang}|${lang.slice(0, 3)}\\.|${nu.getDate()}\\.\\s*${md})`, 'i')
  const fund = []
  const gaa = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = gaa.nextNode(); n; n = gaa.nextNode()) {
    const el = n.parentElement
    if (!el || !re.test(n.textContent)) continue
    const st = getComputedStyle(el)
    if (st.display === 'none' || st.visibility === 'hidden') continue
    const r = el.getBoundingClientRect()
    if (r.height > 0 && r.width > 0 && r.top >= 0 && r.top < window.innerHeight - 60) fund.push(n.textContent.trim())
  }
  return fund
})

const vite = await startVite(); const browser = await launchBrowser()
try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-enkel-visning]').waitFor({ state: 'visible', timeout: 30000 })
    const pas = page.locator(`[data-enkel-visning] [data-enkel-pas="${SESSION_ID}"]`).first()
    await pas.locator('[data-enkel-pas-lavet]').waitFor({ state: 'visible', timeout: 20000 })
    await page.waitForTimeout(1500)

    const steder = await dagSteder(page)
    console.log('MAAL dagen i første skærm:', steder.length, JSON.stringify(steder))
    kraev(steder.length === 1, `dagen står ét sted i første skærm (${steder.length}: ${steder.join(' | ')})`)
    const titel = (await pas.locator('h3').first().innerText()).trim()
    kraev(titel.length > 0, `dagens pas har stadig sin titel (${titel})`)
    const knap = pas.locator('[data-enkel-pas-lavet]')
    const r = await knap.boundingBox()
    kraev(r != null && r.y >= 0 && r.y < 844 - 60, '"Pas lavet" på dagens pas ses uden at scrolle')
    await page.screenshot({ path: join(DIR, `${fase}-dag-390.png`), fullPage: false })

    await knap.click()
    kraev(await pas.locator('[data-enkel-fortryd]').waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false),
      'ét tryk på "Pas lavet" starter gemningen af dagens pas')
    await pas.locator('[data-enkel-fortryd]').click()
    kraev(await knap.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false), 'Fortryd giver "Pas lavet" igen')
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log('OK: dag en gang 4299')
