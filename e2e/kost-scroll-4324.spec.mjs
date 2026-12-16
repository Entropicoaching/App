// 4324 (Marc 15. dec. ca. 17:2x: "for meget fylde på kost siden ... over 10 sek at scrolle"; 4233 satte scroll højst 1688 px).
// Efter 4301, 4312 og 4318 (mangler-linje og vægt i toppen) måles Kost igen med en fuld dag: 4 måltider med i alt 20 varer,
// alle måltider spist og vejet i dag. Kræver scroll højst 2 skærmhøjder med indkøb lukket, indkøb med 20 varer bag én knap,
// og at Ret gram kun findes i Ugens måltid (ingen gammel dagsliste). Syntetisk testuge, opdigtet atlet, kun mocken.
// Kør: E2E_FASE=foer|efter E2E_VITE_PORT=5434 E2E_MOCK_PORT=8434 VITE_SUPABASE_URL=http://127.0.0.1:8434 node e2e/kost-scroll-4324.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'
import { fridaFood } from './frida-foedevare-4222.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4324')
const H = 844, VAEGT = '82,4', GRAENSE = 2 * H
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }

// Fuld dag: 4 måltider à 5 forskellige varer (20 varer i indkøb).
const DAG = [
  ['Morgenmad', [['Havregryn', 90], ['Skyr naturel', 200], ['Banan', 120], ['Appelsin', 150], ['Blåbær', 75]]],
  ['Frokost', [['Rugbrød', 160], ['Tun i vand', 110], ['Tomat', 100], ['Agurk', 100], ['Gulerod', 100]]],
  ['Aftensmad', [['Kyllingebryst', 180], ['Spinat', 100], ['Broccoli', 150], ['Olivenolie', 10], ['Løg', 50]]],
  ['Mellemmåltid', [['Æble', 150], ['Hytteost', 150], ['Mandler', 25], ['Knækbrød', 30], ['Valnødder', 20]]],
]
const s = seed(MANDAG)
const snap = createPlanSnapshot({ goal: 'vedligehold', intensity: 0,
  meals: DAG.map(([name, dele], m) => ({ name, portions: dele.map(([n, g], i) => ({ grams: g, food: fridaFood(`syn:4324-${m}-${i}`, n) })) })) })
for (const v of s.tables.kostplan_v1_versions) Object.assign(v, structuredClone(snap), { calculation_basis: { opskrift_ids: [null, null, null, null] } })
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } else noter('ok: ' + tekst) }

const maal = page => page.evaluate(() => {
  const kost = document.querySelector('section[aria-label="Kost i dag"]')
  const lag = kost?.parentElement, ramme = lag?.parentElement
  const navn = el => el.getAttribute('aria-label') || el.querySelector('h2,h3,summary,button')?.textContent?.trim().slice(0, 50) || el.tagName
  const ud = []
  for (const el of ramme ? ramme.children : []) {
    const r = el.getBoundingClientRect()
    if (r.height) ud.push({ navn: navn(el), top: Math.round(r.top + scrollY), hoejde: Math.round(r.height) })
  }
  return { sider: document.documentElement.scrollHeight, sektioner: ud }
})
const tabel = m => [`Sidehøjde ${m.sider} px, scroll ${m.sider - H} px (grænse ${GRAENSE} px).`,
  '| sektion | top px | højde px |', '|---|---|---|', ...m.sektioner.map(x => `| ${x.navn.replace(/\|/g, '/')} | ${x.top} | ${x.hoejde} |`)].join('\n')

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: H }, colorScheme: 'dark' })
  const page = await ctx.newPage()
  page.on('pageerror', e => fejl.push(e.message))
  page.on('console', m => { if (m.type() === 'error') fejl.push('console: ' + m.text()) })
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  const tid = MANDAG + 'T19:00:00Z'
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
  await ugen.waitFor({ timeout: 20000 })
  await page.waitForTimeout(2000)

  // Alle 4 måltider spist, som atleten gør det (næste måltid, Spist som planlagt).
  for (let i = 0; i < 4; i++) {
    const naeste = kost.locator('[data-kost-naeste]')
    if (!(await naeste.count())) break
    const id = await naeste.getAttribute('data-kost-naeste')
    noter(`logger ${i + 1}: ${id} ${(await naeste.textContent()).trim().slice(0, 60)}`)
    await naeste.click()
    await ugen.locator(`[data-maaltid-dybde="${id}"]`).waitFor({ timeout: 10000 })
    const knapSpist = ugen.locator(`[data-maaltid-handling="${id}"]`).getByRole('button', { name: /Spist som planlagt$/ })
    if (i === 0) {
      // Med et måltid åbent før spist: Ret gram står én gang på hele siden, og kun i Ugens måltid.
      const retAlle = await page.locator('summary', { hasText: /^Ret gram/ }).count()
      const retUgen = await ugen.locator(`[data-maaltid-dybde="${id}"] summary`, { hasText: /^Ret gram/ }).count()
      noter(`Ret gram med måltid åbent: på siden ${retAlle}, i Ugens måltid ${retUgen}`)
      tjek(retAlle === 1 && retUgen === 1, 'Ret gram findes ét sted, i Ugens måltid')
    }
    await knapSpist.first().click()
    await page.waitForTimeout(1200)
    const tilbage = ugen.locator('[data-tilbage]')
    if (await tilbage.count() && await tilbage.first().isVisible()) await tilbage.first().click()
    await page.waitForTimeout(500)
  }
  const spist = mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID).length
  noter('måltidslog i mocken: ' + spist)
  tjek(spist >= 4, '4 måltider spist')

  // Vejet i dag.
  const vejDig = kost.getByRole('button', { name: 'Vej dig', exact: true })
  if (await vejDig.count()) await vejDig.click(); else await kost.locator('[data-kost-log-knap]').click()
  await kost.getByLabel('Vægt i kg').fill(VAEGT)
  await kost.getByRole('button', { name: 'Gem vægt' }).click()
  await kost.getByText(/Vægt gemt|Vægt: 82,4 kg/).first().waitFor({ timeout: 10000 })
  await page.waitForTimeout(800)
  await kost.locator('[data-kost-log-knap]').click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(1500)
  tjek(await kost.getByText(`${VAEGT} kg i dag`, { exact: true }).count() === 1, 'vejet i dag står i toppen')

  const m = await maal(page)
  noter(`== ${FASE.toUpperCase()}: fuld dag, indkøb lukket ==\n` + tabel(m))
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-fuld-dag-hel-390.png`), fullPage: true })
  tjek(m.sider - H <= GRAENSE, `scroll ${m.sider - H} px er højst ${GRAENSE} px`)

  // Ingen dobbelte visninger: ingen gammel dagsliste, Ret gram kun i Ugen.
  tjek(await page.locator('details[aria-label="Dagens plan"]').count() === 0, 'ingen gammel dagsliste "Dagens plan"')
  tjek(await page.locator('summary', { hasText: /^Ret gram/ }).count() === await ugen.locator('summary', { hasText: /^Ret gram/ }).count(), 'Ret gram står ikke uden for Ugen')
  tjek(await page.getByRole('button', { name: 'Uge og indkøb', exact: true }).count() === 0, 'det gamle lag "Uge og indkøb" er væk')

  // Indkøb med 20 varer bag én knap.
  const indkoeb = page.getByRole('button', { name: /^Indkøb \(\d+ varer?\)$/ })
  tjek(await indkoeb.count() === 1, 'én knap "Indkøb (N varer)"')
  const knap = (await indkoeb.first().innerText().catch(() => '')).trim()
  noter('indkøbsknap: ' + knap)
  tjek(/\(20 varer\)/.test(knap), 'indkøb har 20 varer')
  tjek(await page.locator('section[aria-label="Indkøb fra kostplanen"]').count() === 0, 'indkøbslisten tegnes først ved tryk')
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + (e?.message ?? e).split(String.fromCharCode(10))[0]) } finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, `gennemgang-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
