// 4362 (Marc 15. dec. ca. 21:10: "alt det første over er stadig lidt forvirrende i sær når den samme ting opstår 2 gnge ...
// forvent ikke altid brugeren sætter sig og læser alt i kronologisk rækkefølge det skal være iniativt").
// 4331 talte kun teksten over første måltid i Ugen. Denne prøve tæller al synlig tekst på hele Kost (Kost i dag, Indkøb og Ugen)
// i tre tilstande ved 390 x 844 mod mocken (syntetisk testuge fra 4229, opdigtet atlet):
//   A. start på dagen, B. næste måltid åbnet med ét tryk, C. halv dag logget og vejet i dag (log lukket).
// Hver oplysning (kcal-mål, proteinmål, mangler, vægt, indkøb, næste måltids ret og tal) må stå højst én gang pr. visning.
// Kør: E2E_FASE=foer|efter E2E_VITE_PORT=5462 E2E_MOCK_PORT=8462 VITE_SUPABASE_URL=http://127.0.0.1:8462 node e2e/kost-et-sted-4362.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4362')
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
const tal = tekst => (String(tekst).match(/\d[\d.,]*/g) ?? []).map(n => n.replace(/[.,]$/, ''))
const gange = (tekst, n) => tal(tekst).filter(t => t === n).length
const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const tekstGange = (tekst, del) => (tekst.match(new RegExp(esc(del), 'g')) ?? []).length

// 4390: udeluk afgrænser bort et område (ingredienslisten), så måltidets egne tal ikke tælles sammen med ingrediensernes.
// Al synlig tekst på Kost: fra Kost i dag til og med Ugen (hovedmenu, sidehoved og afsnittene under Ugen tælles ikke).
const kostTekst = (page, udeluk = null) => page.evaluate(udeluk => {
  const fra = document.querySelector('[data-kost-i-dag]'), til = document.querySelector('section[data-uge-overblik]')
  if (!fra || !til) return null
  const dele = []
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!(fra.contains(n) || (fra.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING))) continue
    if (!til.contains(n) && (til.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING)) break
    const el = n.parentElement
    if (!el || !n.textContent.trim() || el.closest('script,style,[aria-hidden="true"]') || (udeluk && el.closest(udeluk))) continue
    if (!el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) continue
    dele.push(n.textContent.trim())
  }
  return dele.join(' ').replace(/\s+/g, ' ')
}, udeluk)

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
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
  const ugen = page.locator('section[data-uge-overblik]')
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(2000)
  noter(`== ${FASE.toUpperCase()} ==`)
  const maal = async () => {
    const t = (await kost.locator('[data-kost-i-dag-tal]').textContent()).trim().replace(/\s+/g, ' ')
    return t.match(/I dag ([\d.]+) af ([\d.]+) kcal · ([\d.]+) af ([\d.]+) g protein/)
  }
  const faelles = (navn, tekst, m) => {
    tjek(gange(tekst, m[2]) === 1, `${navn}: kcal-målet ${m[2]} står én gang (${gange(tekst, m[2])})`)
    tjek(gange(tekst, m[4]) === 1, `${navn}: proteinmålet ${m[4]} står én gang (${gange(tekst, m[4])})`)
    tjek(tekstGange(tekst, 'Indkøb') <= 1, `${navn}: indkøb står højst én gang (${tekstGange(tekst, 'Indkøb')})`)
  }

  // A. Start på dagen.
  const mA = await maal()
  tjek(!!mA, 'overskriften har kcal-mål og proteinmål')
  const a = await kostTekst(page)
  noter(`A tekst: "${a}"`)
  faelles('A', a, mA)
  const naeste = kost.locator('[data-kost-naeste]')
  const id = await naeste.getAttribute('data-kost-naeste')
  const ret = (await naeste.textContent()).match(/Næste: (.+?) ›/)?.[1]?.replace(/\.{3}$|…$/, '')
  noter(`næste måltid: ${ret}`)
  tjek(!!ret && tekstGange(a, ret) === 1, `A: næste måltids ret står én gang (${ret && tekstGange(a, ret)})`)
  await page.screenshot({ path: join(SKAERM, `${FASE}-a-kost-i-dag-390.png`) })

  // B. Næste måltid åbnet med ét tryk.
  await naeste.click()
  const dybde = ugen.locator(`[data-maaltid-dybde="${id}"]`)
  await dybde.waitFor({ timeout: 10000 })
  await page.waitForTimeout(1500)
  const b = await kostTekst(page)
  noter(`B tekst: "${b}"`)
  faelles('B', b, mA)
  const bTal = await kostTekst(page, '[data-ingredienser]')
  const dybdeTal = (await dybde.locator('[data-dybde-tal]').innerText()).replace(/\s+/g, ' ')
  const [kcal, protein, kulh, fedt] = tal(dybdeTal)
  noter(`måltidets tal: ${dybdeTal}`)
  tjek(tekstGange(b, ret) === 1, `B: rettens navn står én gang (${tekstGange(b, ret)})`)
  tjek(gange(bTal, kcal) === 1, `B: måltidets kcal ${kcal} står én gang (${gange(bTal, kcal)})`)
  tjek(tekstGange(bTal, `${kulh} g kulh`) === 1, `B: måltidets kulhydrat ${kulh} g står én gang (${tekstGange(bTal, `${kulh} g kulh`)})`)
  tjek(tekstGange(bTal, `${protein} g protein`) === 1, `B: måltidets protein ${protein} g står én gang (${tekstGange(bTal, `${protein} g protein`)})`)
  tjek(tekstGange(bTal, `${fedt} g fedt`) === 1, `B: måltidets fedt ${fedt} g står én gang (${tekstGange(bTal, `${fedt} g fedt`)})`)
  const dybdeBoks = await dybde.boundingBox()
  tjek(dybdeBoks && dybdeBoks.y >= 0 && dybdeBoks.y < 844 / 2, `B: måltidet står øverst på skærmen efter trykket (y ${dybdeBoks && Math.round(dybdeBoks.y)})`)
  await page.screenshot({ path: join(SKAERM, `${FASE}-b-maaltid-aabent-390.png`) })

  // Ret gram viser stadig de rettede tal, når atleten åbner det.
  await dybde.locator('summary', { hasText: /^Ret gram/ }).click()
  await page.waitForTimeout(500)
  tjek(await dybde.locator('[data-maaltid-handling]').getByText(/kcal · .* g kulhydrat · .* g fedt/).isVisible(), 'B: Ret gram viser tallene for de valgte gram')
  await dybde.locator('summary', { hasText: /^Ret gram/ }).click()
  await page.waitForTimeout(300)

  // C. Halv dag: måltidet spist, vejet, log lukket.
  await dybde.locator('[data-maaltid-handling]').getByRole('button', { name: /Spist som planlagt$/ }).click()
  await page.waitForTimeout(1500)
  if (await ugen.locator('[data-tilbage]').count()) await ugen.locator('[data-tilbage]').click()
  await page.waitForTimeout(800)
  await kost.getByRole('button', { name: 'Vej dig', exact: true }).click()
  const felt = kost.getByLabel('Vægt i kg')
  await felt.waitFor({ timeout: 10000 })
  await felt.fill(VAEGT)
  await kost.getByRole('button', { name: 'Gem vægt' }).click()
  await kost.getByText(/Vægt gemt|82,4 kg i dag/).first().waitFor({ timeout: 10000 })
  await page.waitForTimeout(800)
  await kost.locator('[data-kost-log-knap]').click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(1500)
  const mC = await maal()
  const c = await kostTekst(page)
  noter(`C tekst: "${c}"`)
  faelles('C', c, mC ?? mA)
  const mangler = (await kost.locator('[data-kost-i-dag-mangler]').first().textContent().catch(() => '')).trim()
  for (const n of tal(mangler)) tjek(gange(c, n) === 1, `C: mangler-tallet ${n} står én gang (${gange(c, n)})`)
  tjek(gange(c, VAEGT) === 1, `C: vægten ${VAEGT} står én gang (${gange(c, VAEGT)})`)
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + (e?.message ?? e).split(String.fromCharCode(10))[0]) } finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  process.exitCode = ok ? 0 : 1
  writeFileSync(join(SKAERM, `gennemgang-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
  process.exit(ok ? 0 : 1)
}
