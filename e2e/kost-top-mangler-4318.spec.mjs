// 4318 (Marc 15. dec. ca. 21:10: "forvent ikke altid brugeren sætter sig og læser alt i kronologisk rækkefølge det skal være iniativt";
// 4312 KONTROL: linjen "mangler" var skjult i det kompakte kort; 4301 TJEK: dagens vægt stod kun i loggen).
// Atletens Kost ved 390 x 844 mod mocken (syntetisk testuge fra 4229, opdigtet atlet). Øverst i Kost i dag, uden rulning:
// uden vejning i dag står "Vej dig" (ét tryk åbner vægtfeltet); efter ét måltid står, hvad der mangler; efter vejning står "82,4 kg i dag".
// Intet tal i mangler-linjen står også i overskriften, og vægten står én gang i det lukkede kort.
// Kør: E2E_FASE=foer|efter E2E_VITE_PORT=5432 E2E_MOCK_PORT=8432 VITE_SUPABASE_URL=http://127.0.0.1:8432 node e2e/kost-top-mangler-4318.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, ROOT } from './harness.mjs'
import { seed } from './kost-testuge-4229.seed.mjs'

const MANDAG = process.env.E2E_MANDAG || '2026-12-14'
const FASE = process.env.E2E_FASE || 'efter'
const SKAERM = process.env.E2E_SKAERM || join(ROOT, 'plan', '4318')
const H = 844, VAEGT = '82,4'
mkdirSync(SKAERM, { recursive: true })
const log = []
const noter = (...a) => { const t = a.join(' '); log.push(t); console.log(t) }
const s = seed(MANDAG)
const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = []
let ok = true
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } else noter('ok: ' + tekst) }
// Synlig uden rulning: elementet findes, er synligt og ligger helt inden for de første 844 px.
const overFolden = async loc => {
  if (!(await loc.count()) || !(await loc.first().isVisible())) return false
  const b = await loc.first().boundingBox()
  return !!b && b.y >= 0 && b.y + b.height <= H
}
const tal = tekst => (String(tekst).match(/\d[\d.,]*/g) ?? []).map(n => n.replace(/[.,]$/, ''))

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
  const ugen = page.locator('[data-uge-overblik]')
  await kost.locator('[data-kost-i-dag-tal]').waitFor({ timeout: 20000 })
  await page.waitForTimeout(2000)
  await page.evaluate(() => window.scrollTo(0, 0))
  noter(`== ${FASE.toUpperCase()} ==`)

  // 1. Uden vejning i dag: "Vej dig" øverst.
  const vejDig = kost.getByRole('button', { name: 'Vej dig', exact: true })
  tjek(await overFolden(vejDig), 'uden vejning står "Vej dig" over folden')

  // 2. Ét måltid logges, som atleten gør det; så står, hvad der mangler, øverst.
  const naeste = kost.locator('[data-kost-naeste]')
  const id = await naeste.getAttribute('data-kost-naeste')
  noter(`logger: ${(await naeste.textContent()).trim()}`)
  await naeste.click()
  await ugen.locator(`[data-maaltid-dybde="${id}"]`).waitFor({ timeout: 10000 })
  await ugen.locator(`[data-maaltid-handling="${id}"]`).getByRole('button', { name: /Spist som planlagt$/ }).click()
  await page.waitForTimeout(1500)
  if (await ugen.locator('[data-tilbage]').count()) await ugen.locator('[data-tilbage]').click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(1500)
  const talTekst = (await kost.locator('[data-kost-i-dag-tal]').textContent()).trim().replace(/\s+/g, ' ')
  noter(`overskrift: "${talTekst}"`)
  const mangler = kost.locator('[data-kost-i-dag-mangler]')
  const manglerTekst = (await mangler.count()) ? (await mangler.first().textContent()).trim() : ''
  noter(`mangler-linje: "${manglerTekst}"`)
  tjek(await overFolden(mangler), 'mangler-linjen står over folden efter ét måltid')
  tjek(/^Mangler [\d.]+ (kcal|g protein)/.test(manglerTekst), 'mangler-linjen siger, hvad der mangler')
  const dobbelt = tal(manglerTekst).filter(n => tal(talTekst).includes(n))
  tjek(manglerTekst && !dobbelt.length, `intet tal i mangler-linjen står også i overskriften ${JSON.stringify(dobbelt)}`)
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-top-390-uden-vejning.png`) })

  // 3. "Vej dig" åbner den eksisterende vejning med ét tryk.
  if (await vejDig.count()) await vejDig.click(); else await kost.locator('[data-kost-log-knap]').click()
  const felt = kost.getByLabel('Vægt i kg')
  await felt.waitFor({ timeout: 10000 })
  tjek(await felt.isVisible(), 'vægtfeltet ses efter ét tryk')
  await felt.fill(VAEGT)
  await kost.getByRole('button', { name: 'Gem vægt' }).click()
  await kost.getByText(/Vægt gemt|Vægt: 82,4 kg/).first().waitFor({ timeout: 10000 })
  await page.waitForTimeout(1000)
  await kost.locator('[data-kost-log-knap]').click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(1000)

  // 4. Efter vejning: vægten øverst, ingen "Vej dig", vægten én gang i det lukkede kort.
  const top = kost.getByText(`${VAEGT} kg i dag`, { exact: true })
  tjek(await overFolden(top), `"${VAEGT} kg i dag" står over folden efter vejning`)
  tjek(!(await vejDig.count()) || !(await vejDig.isVisible()), '"Vej dig" er væk efter vejning')
  const synligTekst = (await kost.innerText()).replace(/\s+/g, ' ')
  tjek(synligTekst.split(VAEGT).length - 1 === 1, `vægten står én gang i det lukkede kort ("${synligTekst.slice(0, 300)}")`)
  tjek(await overFolden(mangler), 'mangler-linjen står stadig over folden')
  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  await page.screenshot({ path: join(SKAERM, `${FASE}-kost-top-390-vejet.png`) })
  noter('browserfejl: ' + JSON.stringify(fejl))
  if (fejl.length) ok = false
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + (e?.message ?? e).split(String.fromCharCode(10))[0]) } finally {
  noter(ok ? 'RESULTAT: PASS' : 'RESULTAT: FAIL')
  writeFileSync(join(SKAERM, `gennemgang-${FASE}.txt`), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
}
