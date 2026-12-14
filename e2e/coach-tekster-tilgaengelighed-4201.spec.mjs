// ORDRE 4201: Siden sidst og Indbakken hos coachen. Ingen metatekst og ingen tankestreger; axe (knapnavne, kontrast 4.5:1)
// er ren; alle knapper og folde er mindst 44 px; fokus er synligt ved tastatur. Mock, syntetisk coach og atlet, Chromium, 390 px.
// Kørsel: E2E_VITE_PORT=5201 E2E_MOCK_PORT=8201 VITE_SUPABASE_URL=http://127.0.0.1:8201 [E2E_4201_OUT=mappe] node e2e/coach-tekster-tilgaengelighed-4201.spec.mjs
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR, ROOT } from './harness.mjs'

const BREDDE = 390, HOEJDE = 844
const UD = process.env.E2E_4201_OUT || OUT_DIR
const AXE = readFileSync(join(ROOT, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8')
// Metatekst: tekst om appens egen mekanik i stedet for hvad coachen kan gøre.
const META = [/Første gang/, /herfra/i, /huskes/i, /browser/i, /enheder/i, /Hver atlet står i én række/, /Navigationen/, /pr\. type/]
const TANKESTREG = /[–—]/

function seed() {
  const s = buildSeed()
  const nu = Date.now()
  s.tables.messages = [1, 2].map(i => ({ id: `4201000${i}-0000-4000-8000-00000000000${i}`, athlete_id: ATHLETE_ID, sender_role: 'athlete',
    sender_id: ATHLETE_ID, content: `Syntetisk besked ${i}`, created_at: new Date(nu - i * 3600000).toISOString(), read_at: null, track: 'general' }))
  s.tables.weekly_checkin_v1 = [{ athlete_id: ATHLETE_ID, week_start: '2026-12-07', sleep_hours: 7, energy: 4, stress: 2, pain: 6, comment: null, sent_at: new Date(nu - 7200000).toISOString() }]
  return s
}

const fund = []
const krav = (ok, tekst) => { if (!ok) fund.push(tekst) }

async function maal(page, navn, scope) {
  const tekst = await page.locator(scope).first().innerText()
  for (const re of META) krav(!re.test(tekst), `${navn}: metatekst ${re} i "${(tekst.match(new RegExp(`.{0,40}${re.source}.{0,40}`, re.flags)) ?? [''])[0]}"`)
  krav(!TANKESTREG.test(tekst), `${navn}: tankestreg i teksten`)
  krav(!/(?:^|\n)(\d+) af \1(?:\n|$)/.test(tekst), `${navn}: "N af N" gentager tallet over sig`)
  await page.addScriptTag({ content: AXE })
  const axe = await page.evaluate(async s => {
    const r = await window.axe.run({ include: [s] }, { runOnly: { type: 'rule', values: ['button-name', 'summary-name', 'color-contrast', 'link-name', 'label', 'aria-allowed-attr', 'nested-interactive'] } })
    return r.violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`)
  }, scope)
  for (const v of axe) krav(false, `${navn}: axe ${v}`)
  // Trykmål og synligt tastaturfokus for alt, der kan trykkes, i visningen.
  await page.keyboard.press('Tab')
  const kontrol = await page.evaluate(s => {
    const out = []
    const root = document.querySelector(s)
    const els = [...root.querySelectorAll('button, summary, a[href], input, select, textarea, [role="button"]')]
      .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.closest('details:not([open]) > :not(summary)') })
    for (const el of els) {
      const r = el.getBoundingClientRect()
      const navn = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.tagName).trim().slice(0, 40)
      if (r.height < 44 || r.width < 44) out.push(`trykmål ${Math.round(r.width)}x${Math.round(r.height)} px: "${navn}"`)
      if (el.disabled) continue
      el.focus()
      const st = getComputedStyle(el)
      const synlig = (st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) >= 2) || (st.boxShadow && st.boxShadow !== 'none')
      if (!synlig) out.push(`fokus ikke synligt: "${navn}"`)
    }
    return out
  }, scope)
  for (const k of kontrol) krav(false, `${navn}: ${k}`)
}

async function main() {
  const mock = createMockSupabase(seed())
  await mock.listen(MOCK_PORT)
  const vite = await startVite(), browser = await launchBrowser()
  const fejl = []
  try {
    const page = await browser.newPage({ viewport: { width: BREDDE, height: HOEJDE }, colorScheme: 'dark' })
    page.setDefaultTimeout(20000)
    page.on('pageerror', err => fejl.push(err.message))
    await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator('[data-u11-sidst-forklaring]').first().waitFor({ timeout: 30000 })
    await page.waitForTimeout(1200)
    // Første åbning.
    await maal(page, 'Siden sidst, første åbning', '[data-u11-top="atleter"]')
    // Genåbnet inden for 30 minutter.
    await page.reload()
    await page.locator('[data-u11-sidst-forklaring]').first().waitFor({ timeout: 30000 })
    await page.waitForTimeout(1200)
    await maal(page, 'Siden sidst, genåbnet', '[data-u11-top="atleter"]')
    await page.locator('[data-u11-top="atleter"]').scrollIntoViewIfNeeded()
    await page.screenshot({ path: join(UD, `siden-sidst-4201-${BREDDE}.png`), fullPage: false })
    // Indbakken.
    const knap = page.getByRole('button', { name: /COACH BRIEFING/i })
    if (await knap.count()) await knap.last().click(); else await page.getByText(/COACH BRIEFING/i).first().click()
    await page.getByRole('heading', { name: 'Indbakke' }).waitFor({ state: 'visible' })
    await page.locator('[data-coach-action]').first().waitFor({ state: 'visible' })
    await page.waitForTimeout(800)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: join(UD, `indbakke-4201-${BREDDE}.png`), fullPage: false })
    await maal(page, 'Indbakken', 'main[data-entropi2-coach]')
    krav(!fejl.length, `browserfejl: ${fejl.join(' | ')}`)
  } catch (err) { fund.push(`FEJL: ${err.message}`) }
  finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close?.().catch?.(() => {}) }
  if (fund.length) { console.error(`RØD (${fund.length}):\n` + fund.map(f => `  ${f}`).join('\n')); process.exitCode = 1 }
  else console.log(`GRØN: ${BREDDE} px · Siden sidst og Indbakken: ingen metatekst, axe ren, trykmål 44 px, synligt fokus`)
}
if (process.argv[1] && process.argv[1].endsWith('coach-tekster-tilgaengelighed-4201.spec.mjs')) main()
