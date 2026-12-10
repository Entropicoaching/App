// ORDRE 3641 · coachens samtale: en læst besked bliver læst efter manuel hentning; en afsendelse, der fik netfejl
// efter at serveren gemte den, giver kun én besked, når coachen genindlæser og sender igen; atleten ser én besked.
// Syntetisk coach og atlet, mock (ingen RLS), Chromium, 390 px, lys og mørk (E2E_TEMA=lys eller moerk, standard begge).
// Kørsel: E2E_VITE_PORT=5641 E2E_MOCK_PORT=8641 VITE_SUPABASE_URL=http://127.0.0.1:8641 node e2e/coach-samtale-laest-og-send-3641.spec.mjs
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const FAST = new Date('2026-12-06T09:00:00Z')
const SVAR = 'Syntetisk svar: godt arbejde, hold tempoet.'
const INDLAEG = 'Syntetisk besked fra atleten'
const TEMAER = process.env.E2E_TEMA ? [process.env.E2E_TEMA] : ['lys', 'moerk']
const UD = process.env.E2E_3641_OUT || OUT_DIR

function seed() {
  const s = buildSeed({ now: FAST })
  s.tables.messages = [
    { id: 'cccccccc-3641-4641-8641-cccccccccc01', athlete_id: ATHLETE_ID, sender_role: 'athlete', content: INDLAEG,
      category: 'besked', read_by_coach: false, created_at: '2026-12-05T09:00:00Z' },
  ]
  s.tables.video_analyses = []
  return s
}

async function login(page, user) {
  await page.goto(APP_URL, { timeout: 120000 })
  await page.locator('#athlete-auth-email').fill(user.email)
  await page.locator('#athlete-auth-password').fill(user.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

async function aabnSamtale(page) {
  // Efter genindlæsning husker appen måske den åbne atlet og fane; ellers åbnes de med tryk.
  const aaben = page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).first()
  const tekst = page.getByText(INDLAEG).filter({ visible: true }).first()
  await aaben.or(tekst).first().waitFor({ state: 'visible', timeout: 40000 })
  if (!(await tekst.isVisible())) {
    await aaben.click()
    await page.getByRole('button', { name: /Beskeder/ }).first().click({ timeout: 25000 })
  }
  await tekst.waitFor({ state: 'visible', timeout: 25000 })
}

const lyt = (page, fejl, navn) => {
  page.on('pageerror', err => fejl.push(`${navn}: ${err.message}`))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) fejl.push(`${navn}: ${m.text()}`) })
}

// Samtalen viser ulæst på rækken ("Ulæst") og på spring-knappen ("N ulæste"); begge skal være væk.
async function ventUlaest(page, tema, hvornaar, ventMs = 10000) {
  const tilstand = () => page.evaluate(() => ({
    raekker: [...document.querySelectorAll('ol > li > button')].filter(b => b.textContent.split(' · ').map(t => t.trim()).includes('Ulæst')).length,
    spring: [...document.querySelectorAll('button')].map(b => b.textContent.trim().match(/^(\d+) ulæste/)).filter(Boolean).map(m => Number(m[1])),
  }))
  const end = Date.now() + ventMs
  let t = await tilstand()
  while ((t.raekker > 0 || t.spring.some(n => n > 0)) && Date.now() < end) { await page.waitForTimeout(250); t = await tilstand() }
  assert.equal(t.raekker, 0, `${tema}: ingen række står som Ulæst ${hvornaar}`)
  assert.ok(t.spring.every(n => n === 0), `${tema}: spring-knappen siger 0 ulæste ${hvornaar}: ${JSON.stringify(t.spring)}`)
}

const coachRaekker = mock => mock.table('messages').filter(m => m.sender_role === 'coach' && m.content === SVAR)

// tilstand 'gemt': serveren gemmer, klienten får netfejl. 'tabt': forbindelsen dør, før serveren gemmer.
async function koerTema(browser, mock, tema, fejl, skaermbillede, tilstand) {
  const viewport = { width: 390, height: 844 }
  const ctx = await browser.newContext({ viewport, colorScheme: tema === 'lys' ? 'light' : 'dark' })
  await ctx.addInitScript(valgt => {
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi:tema', valgt === 'lys' ? 'lys' : 'moerk')
  }, tema)
  // Første POST til messages: serveren gemmer rækken, men klienten får netfejl (som en forbindelse, der dør midt i svaret).
  let tabt = 0
  await ctx.route('**/rest/v1/messages*', async route => {
    const req = route.request()
    if (req.method() === 'POST' && tabt === 0) {
      tabt++
      if (tilstand === 'gemt') await route.fetch().catch(() => {})
      return route.abort('failed')
    }
    return route.continue()
  })
  let page = await ctx.newPage()
  lyt(page, fejl, `coach-${tema}`)
  await page.clock.setFixedTime(FAST)
  await login(page, COACH_USER)
  await aabnSamtale(page)

  // 1. Coachen har læst beskeden: markeringen er sat hos serveren.
  const raekke = () => mock.table('messages').find(m => m.content === INDLAEG)
  for (let i = 0; i < 40 && !raekke().read_by_coach; i++) await page.waitForTimeout(250)
  assert.equal(raekke().read_by_coach, true, `${tema}: beskeden er markeret læst hos serveren`)
  await ventUlaest(page, tema, 'efter åbning')

  // 2. Manuel hentning (appen kommer tilbage i fokus): stadig læst, ingen ny ulæst.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.waitForTimeout(1500)
  assert.equal(raekke().read_by_coach, true, `${tema}: stadig læst efter hentning`)
  await ventUlaest(page, tema, 'efter hentning', 0)
  if (skaermbillede) await page.screenshot({ path: join(UD, `coach-samtale-3641-laest-${tema}.png`), fullPage: false })

  // 3. Svar; netfejl efter at serveren har gemt; genindlæs midt i send.
  const felt = page.locator('textarea[aria-label="Din besked"]')
  await felt.fill(SVAR)
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  for (let i = 0; i < 40 && !(tabt === 1 && (tilstand === 'tabt' || coachRaekker(mock).length > 0)); i++) await page.waitForTimeout(250)
  assert.equal(tabt, 1, `${tema}: første afsendelse ramte netfejlen`)
  assert.equal(coachRaekker(mock).length, tilstand === 'gemt' ? 1 : 0, `${tema} ${tilstand}: serverens rækker efter netfejlen`)
  await page.reload()
  await aabnSamtale(page)
  await page.waitForTimeout(1500)

  // 4. Send igen. 'gemt': svaret står allerede i tråden, og kladden er væk. 'tabt': kladden står igen i feltet og sendes nu.
  const feltVaerdi = await page.locator('textarea[aria-label="Din besked"]').inputValue()
  if (tilstand === 'tabt') {
    assert.equal(feltVaerdi, SVAR, `${tema}: kladden står igen i feltet efter genindlæsning`)
    await page.getByRole('button', { name: 'Send', exact: true }).click()
    for (let i = 0; i < 40 && coachRaekker(mock).length === 0; i++) await page.waitForTimeout(250)
  } else {
    assert.equal(feltVaerdi, '', `${tema}: svaret er allerede gemt, så feltet er tomt`)
  }
  assert.equal(coachRaekker(mock).length, 1, `${tema} ${tilstand}: præcis ét svar i messages ${tilstand}, ikke to`)
  await page.getByText(SVAR, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 })
  assert.equal(await page.getByText(SVAR, { exact: true }).filter({ visible: true }).count(), 1, `${tema}: coachen ser én besked`)
  if (skaermbillede) await page.screenshot({ path: join(UD, `coach-samtale-3641-sendt-${tema}.png`), fullPage: false })
  const bred = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert.ok(bred <= 0, `${tema}: ingen vandret scroll hos coachen, fandt ${bred}px`)

  // 5. Atleten ser én besked.
  const actx = await browser.newContext({ viewport, colorScheme: tema === 'lys' ? 'light' : 'dark' })
  await actx.addInitScript(({ id, valgt }) => {
    localStorage.setItem('entropi:tema', valgt === 'lys' ? 'lys' : 'moerk')
    try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
    localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
  }, { id: ATHLETE_ID, valgt: tema })
  const atlet = await actx.newPage()
  lyt(atlet, fejl, `atlet-${tema}`)
  await atlet.clock.setFixedTime(FAST)
  await login(atlet, ATHLETE_USER)
  const hjem = atlet.locator('[data-ny-besked]')
  await hjem.waitFor({ state: 'visible', timeout: 30000 })
  await hjem.click()
  await atlet.getByText(SVAR, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 })
  assert.equal(await atlet.getByText(SVAR, { exact: true }).filter({ visible: true }).count(), 1, `${tema}: atleten ser én besked`)
  await actx.close(); await ctx.close()
}

async function main() {
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    let foerste = true
    for (const tema of TEMAER) for (const tilstand of ['gemt', 'tabt']) {
      // Frisk mock pr. kørsel, så rækkerne ikke bæres over.
      const mock = createMockSupabase(seed())
      await mock.listen(MOCK_PORT)
      try { await koerTema(browser, mock, tema, fejl, foerste && tilstand === 'gemt', tilstand); foerste = false } finally { await mock.close().catch(() => {}) }
      console.log(`GRØN: ${tema} ${tilstand} · læst efter hentning, ét svar efter netfejl og genindlæsning, atleten ser én besked`)
    }
    assert.deepEqual(fejl, [], `Ingen fejl forventet: ${JSON.stringify(fejl)}`)
  } catch (err) { console.error('\nFEJL:', err.message); process.exitCode = 1 }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}) }
}
if (process.argv[1] && process.argv[1].endsWith('coach-samtale-laest-og-send-3641.spec.mjs')) main()
