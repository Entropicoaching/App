// 4241 (Marc 15. dec.: "alt det første over er stadig lidt forvirrende i sær når den samme ting opstår 2 gnge ... det skal være iniativt").
// Atletens Kost ved 390 x 844 mod mocken (syntetisk testuge fra 4229, mandag). Lister hvert synligt element over Ugen og kræver:
// højst ét kort over Ugen, ingen oplysning to gange (dagens tal, måltidsnavne), ingen "ovenfor", højst én tekstlinje uden knap,
// dagens tal står ikke igen i Ugen for i dag, og næste måltid åbner med ét tryk i Ugens måltid.
// Kør: E2E_FASE=foer|efter E2E_VITE_PORT=5441 E2E_MOCK_PORT=8441 VITE_SUPABASE_URL=http://127.0.0.1:8441 node e2e/kost-toppen-4241.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4241')
const H = 844
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }
const s = seed(MANDAG)
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } else noter('ok: ' + tekst) }

// Hvert synligt element over Ugen (overskrift, kort, knap, felt, tekst) med type, tekst og top i px.
const overUgen = page => page.evaluate(() => {
  const ugen = document.querySelector('section[data-uge-overblik]')
  const kost = document.querySelector('section[aria-label="Kost i dag"]')
  const top = ugen.getBoundingClientRect().top + scrollY
  const start = (kost?.getBoundingClientRect().top ?? 0) + scrollY - 40
  const synlig = el => { const r = el.getBoundingClientRect(); return r.height > 0 && r.width > 0 && getComputedStyle(el).visibility !== 'hidden' }
  const ud = []
  for (const el of document.querySelectorAll('section, h2, h3, p, small, button, input, summary, label')) {
    if (!synlig(el) || ugen.contains(el) || el.closest('nav')) continue
    const r = el.getBoundingClientRect(), y = r.top + scrollY
    if (y < start || y >= top) continue
    if (['p', 'small', 'label'].includes(el.tagName.toLowerCase()) && el.closest('button')) continue
    const type = el.tagName.toLowerCase() === 'section' ? 'kort' : el.tagName.toLowerCase()
    const tekst = type === 'kort' ? (el.getAttribute('aria-label') || '') : type === 'input' ? `[felt] ${el.getAttribute('aria-label') || el.placeholder}` : el.textContent.trim().replace(/\s+/g, ' ')
    ud.push({ type, tekst, top: Math.round(y), hoejde: Math.round(r.height) })
  }
  return { ugenTop: Math.round(top), ud }
})

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: H }, colorScheme: 'dark' })
  const page = await ctx.newPage()
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const tid = MANDAG + 'T07:00:00Z'
  mock.setClock(tid)
  await page.clock.install({ time: new Date(tid) })
  await page.goto(APP_URL)
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  const ugen = page.locator('section[data-uge-overblik]')
  await ugen.waitFor({ timeout: 20000 })
  await page.waitForTimeout(2500)
  await page.evaluate(() => window.scrollTo(0, 0))
  noter(`${FASE}: sidehøjde ${await page.evaluate(() => document.documentElement.scrollHeight)} px`)
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-hel-390.png`), fullPage: true })
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-top-390.png`) })

  const { ugenTop, ud } = await overUgen(page)
  noter(`== ${FASE.toUpperCase()}: synlige elementer over Ugen (Ugen starter ved ${ugenTop} px) ==`)
  ud.forEach((e, i) => noter(`${String(i + 1).padStart(2)}. ${e.type.padEnd(7)} ${String(e.top).padStart(5)} px  ${e.tekst.slice(0, 110)}`))

  // Højst ét kort over Ugen.
  const kort = ud.filter(e => e.type === 'kort')
  tjek(kort.length <= 1, `højst ét kort over Ugen (${kort.length}: ${kort.map(e => e.tekst).join(', ')})`)
  // Dagens tal (spist af mål) står én gang over Ugen og ikke igen øverst i Ugen for i dag.
  const tal = ud.filter(e => ['p', 'small'].includes(e.type) && /\d+ af [\d.]+ kcal|\d+ kcal og \d+ g protein mangler|\d+ g protein mangler/.test(e.tekst))
  tjek(tal.length <= 1, `dagens kcal og protein står højst én gang over Ugen (${tal.length}: ${tal.map(e => e.tekst).join(' | ')})`)
  const dagSum = await ugen.locator('[data-dag-sum]').count()
  tjek(dagSum === 0, `Ugen gentager ikke dagens spist og mål for i dag (data-dag-sum: ${dagSum})`)
  // Hvert af dagens måltider nævnes højst én gang over Ugen.
  const navne = await ugen.locator('[data-maaltid-kort]').evaluateAll(els => els.map(el => el.querySelector('p, span, div')?.textContent?.trim()).filter(Boolean))
  // Ugen viser allerede alle dagens måltider; over Ugen nævnes kun det næste (ét element).
  const nævnt = ud.filter(e => e.type !== 'kort' && navne.some(navn => e.tekst.includes(navn)))
  tjek(nævnt.length <= 1, `over Ugen nævnes højst ét af dagens måltider (${navne.join(', ')}), det næste (${nævnt.length}: ${nævnt.map(e => e.tekst.slice(0, 40)).join(' | ')})`)
  // Ingen knap, der kun ruller til Ugen lige nedenfor, og ingen henvisning til "ovenfor".
  tjek(!ud.some(e => e.type === 'button' && e.tekst === 'Ugens måltider'), 'ingen knap "Ugens måltider" over Ugen')
  tjek(!ud.some(e => /ovenfor/i.test(e.tekst)), 'ingen henvisning til "ovenfor"')
  // Ingen tekstafsnit over Ugen ud over en linje (tekst uden knap, over 30 px høj); taltallinjen er tal, ikke et afsnit.
  const afsnit = ud.filter(e => ['p', 'small'].includes(e.type) && e.hoejde > 30 && !/^I dag \d/.test(e.tekst))
  tjek(afsnit.length === 0, `ingen tekstafsnit over én linje over Ugen${afsnit.length ? ': ' + afsnit.map(e => e.tekst.slice(0, 60)).join(' | ') : ''}`)
  // Højst 8 synlige elementer over Ugen.
  tjek(ud.length <= 8, `højst 8 synlige elementer over Ugen (${ud.length})`)

  // Næste måltid åbner med ét tryk i Ugens måltid (Spist og Ret gram).
  const naeste = kost.locator('[data-kost-naeste]')
  if (await naeste.count() === 0) tjek(false, 'næste måltid med ét tryk ind findes i Kost i dag')
  else {
    const id = await naeste.getAttribute('data-kost-naeste')
    noter('næste måltid: ' + (await naeste.textContent()).trim())
    await naeste.click()
    await ugen.locator(`[data-maaltid-dybde="${id}"]`).waitFor({ timeout: 10000 })
    tjek(true, 'ét tryk på næste måltid åbner det i Ugens måltid')
    tjek(await ugen.locator(`[data-maaltid-handling="${id}"]`).getByRole('button', { name: /Spist som planlagt$/ }).count() === 1, 'Ugens måltid har Spist som planlagt')
    await page.waitForTimeout(800)
    await page.screenshot({ path: join(SKAERM, `${FASE}-naeste-maaltid-390.png`) })
    await ugen.locator('[data-tilbage]').click()
  }
  // Loggen (vægt, nyt måltid, Alt som planlagt) er bag ét tryk og virker stadig.
  const logKnap = kost.getByRole('button', { name: 'Log mad eller vægt i dag', exact: true })
  if (await logKnap.count() === 0) tjek(false, 'knappen "Log mad eller vægt i dag" findes')
  else {
    await logKnap.click()
    await kost.getByRole('searchbox', { name: 'Nyt måltid' }).waitFor({ timeout: 5000 })
    tjek(await kost.getByLabel('Vægt i kg').isVisible(), 'efter ét tryk: vægtfelt og Nyt måltid står åbne')
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: join(SKAERM, `${FASE}-kost-log-aaben-hel-390.png`), fullPage: true })
  }

  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + (e?.message ?? e).split(String.fromCharCode(10))[0]) } finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, `gennemgang-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
