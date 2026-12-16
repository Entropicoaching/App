// 4301 (Marc 15. dec.: "alt det første over er stadig lidt forvirrende i sær når den samme ting opstår 2 gnge ... forvent ikke altid
// brugeren sætter sig og læser alt i kronologisk rækkefølge det skal være iniativt").
// Atletens Kost ved 390 x 844 mod mocken (syntetisk testuge fra 4229, opdigtet atlet med aktiv kostuge). Atleten logger dagens vægt og
// to måltider (Spist som planlagt), lukker loggen og står øverst. Over folden (de første 844 px) tælles, hvor mange gange dagens kcal,
// dagens protein, dagens vægt og næste måltid står. Hver må stå højst én gang, og Nyt måltid og Egne tal åbner med ét tryk.
// Kør: E2E_FASE=foer|efter E2E_VITE_PORT=5431 E2E_MOCK_PORT=8431 VITE_SUPABASE_URL=http://127.0.0.1:8431 node e2e/kost-top-en-gang-4301.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4301')
const H = 844
const VAEGT = '82,4'
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }
const s = seed(MANDAG)
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } else noter('ok: ' + tekst) }

// Hvert synligt blad med tekst over folden (top under 844 px, siden rullet til top), uden bundmenuen.
const overFolden = page => page.evaluate(h => {
  const synlig = el => { const r = el.getBoundingClientRect(); return r.height > 0 && r.width > 0 && getComputedStyle(el).visibility !== 'hidden' && !el.closest('[hidden],[inert]') }
  const ud = [], els = []
  for (const el of document.body.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE'].includes(el.tagName) || el.closest('nav')) continue
    const egen = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim()
    const felt = el.tagName === 'INPUT' ? (el.value || '') : ''
    if (!egen && !felt) continue
    if (!synlig(el)) continue
    const r = el.getBoundingClientRect()
    if (r.top >= h || r.bottom <= 0) continue
    // Tekst fra hele elementet, så "82,4 kg" tælles én gang, selv om tallet står i et barn.
    const tekst = (felt || el.textContent).trim().replace(/\s+/g, ' ')
    els.push(el)
    ud.push({ tag: el.tagName.toLowerCase(), tekst, top: Math.round(r.top) })
  }
  // Hvert element kender sine indsamlede børn, så en forælder med samme oplysning ikke tælles igen.
  ud.forEach((e, i) => { e.boern = els.map((b, j) => j !== i && els[i].contains(b) ? j : -1).filter(j => j >= 0) })
  return ud
}, H)

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: H }, colorScheme: 'dark' })
  const page = await ctx.newPage()
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const tid = MANDAG + 'T11:00:00Z'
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
  await page.waitForTimeout(2000)

  // Dagens vægt og to måltider logges, som atleten gør det.
  const logKnap = kost.locator('[data-kost-log-knap]')
  await logKnap.click()
  await kost.getByLabel('Vægt i kg').fill(VAEGT)
  await kost.getByRole('button', { name: 'Gem vægt' }).click()
  await kost.getByText(/Vægt gemt|Vægt: 82,4 kg/).first().waitFor({ timeout: 10000 })
  await logKnap.click()
  for (let i = 0; i < 2; i++) {
    const naeste = kost.locator('[data-kost-naeste]')
    const id = await naeste.getAttribute('data-kost-naeste')
    noter(`logger måltid ${i + 1}: ${(await naeste.textContent()).trim()}`)
    await naeste.click()
    await ugen.locator(`[data-maaltid-dybde="${id}"]`).waitFor({ timeout: 10000 })
    await ugen.locator(`[data-maaltid-handling="${id}"]`).getByRole('button', { name: /Spist som planlagt$/ }).click()
    await page.waitForTimeout(1500)
    if (await ugen.locator('[data-tilbage]').count()) await ugen.locator('[data-tilbage]').click()
    await page.waitForTimeout(800)
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(1500)

  const ud = await overFolden(page)
  noter(`== ${FASE.toUpperCase()}: synlig tekst over folden (0 til ${H} px) ==`)
  ud.forEach(e => noter(`${String(e.top).padStart(4)} px  ${e.tag.padEnd(7)} ${e.tekst.slice(0, 120)}`))
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-top-390.png`) })

  // Dagens tal læses fra Kost i dag, så tællingen ikke afhænger af tallene.
  const talTekst = (await kost.locator('[data-kost-i-dag-tal]').textContent()).trim()
  const kcal = talTekst.match(/I dag ([\d.]+)/)?.[1]
  const protein = talTekst.match(/([\d.]+)(?: af [\d.]+)? g protein/)?.[1]
  const naesteNavn = ((await kost.locator('[data-kost-naeste]').textContent().catch(() => '')) || '').match(/Næste: (.+?) ›/)?.[1]
  noter(`dagens tal: "${talTekst}"; kcal ${kcal}, protein ${protein}, vægt ${VAEGT}, næste ${naesteNavn}`)
  // Et element tæller én gang pr. oplysning; en forælder tæller kun, når intet af dens børn selv bærer oplysningen.
  const antal = re => ud.filter(e => re.test(e.tekst) && !e.boern.some(j => re.test(ud[j].tekst))).length
  const esc = v => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const t = {
    kcal: kcal ? antal(new RegExp(`(^|\\D)${esc(kcal)}( af [\\d.]+)? kcal`)) : 0,
    protein: protein ? antal(new RegExp(`(^|\\D)${esc(protein)}( af [\\d.]+)? g protein`)) : 0,
    vaegt: antal(new RegExp(`${esc(VAEGT)}( |\\u00a0)?kg|^${esc(VAEGT)}$`)),
    // Næste måltid: rettens navn, hvor det end står (Næste-knappen eller Ugens kort for i dag).
    naeste: naesteNavn ? antal(new RegExp(esc(naesteNavn.replace(/\.{3}$|…$/, '')))) : 0,
  }
  noter(`TÆLLING ${FASE}: kcal ${t.kcal}, protein ${t.protein}, vægt ${t.vaegt}, næste måltid ${t.naeste} (alle 390 x 844 over folden)`)
  tjek(t.kcal === 1, `dagens kcal står én gang over folden (${t.kcal})`)
  tjek(t.protein === 1, `dagens protein står én gang over folden (${t.protein})`)
  tjek(t.vaegt <= 1, `dagens vægt står højst én gang over folden (${t.vaegt})`)
  tjek(t.naeste <= 1, `næste måltid står højst én gang over folden (${t.naeste})`)

  // Nyt måltid og Egne tal åbner med ét tryk.
  await logKnap.click()
  await kost.getByRole('searchbox', { name: 'Nyt måltid' }).waitFor({ timeout: 5000 })
  tjek(await kost.getByRole('searchbox', { name: 'Nyt måltid' }).isVisible(), 'Nyt måltid står efter ét tryk')
  await kost.getByRole('searchbox', { name: 'Nyt måltid' }).fill('xq')
  const egneKnap = kost.getByRole('button', { name: /Egne tal|notér med egne tal/ })
  await egneKnap.click()
  tjek(await kost.locator('[data-egne-tal]').isVisible(), 'Egne tal åbner med ét tryk under Nyt måltid')
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + (e?.message ?? e).split(String.fromCharCode(10))[0]) } finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, `gennemgang-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
