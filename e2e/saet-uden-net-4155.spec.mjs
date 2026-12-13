// 4155: sætlog uden net. Atleten åbner passet ved 390 px, nettet slukkes (Playwright offline), tre sæt logges,
// siden genindlæses uden forbindelse til serveren, og nettet tændes igen. Sættene skal stå i passet med et
// "venter på net"-mærke, overleve genindlæsningen og nå mocken præcis én gang hver.
// Genindlæsning: i dev-serveren kan siden ikke hentes, når hele browseren er offline (der er ingen service worker),
// så genindlæsningen sker med siden tilgængelig, men med alle kald til Supabase afbrudt (som et center uden dækning
// hvor appen åbnes fra telefonens cache). Kun syntetiske data.
// Kør: E2E_VITE_PORT=5455 E2E_MOCK_PORT=8955 VITE_SUPABASE_URL=http://127.0.0.1:8955 node e2e/saet-uden-net-4155.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const VENTER = /venter på net/i
const tekst = async page => (await page.locator('body').innerText()).replace(/\s+/g, ' ')
const skud = (page, navn) => page.screenshot({ path: join(OUT_DIR, `4155-${navn}.png`), fullPage: false })

async function login(page) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 60000 })
}

const logKnap = page => page.getByRole('button', { name: /^(Godkendt|Som planlagt|Som sidste sæt)$/ }).first()

async function main() {
  const now = new Date()
  const s = buildSeed({ now })
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
  await mock.listen(MOCK_PORT)
  const egne = () => mock.table('exercise_logs').filter(r => r.athlete_id === ATHLETE_ID)
  const vite = await startVite()
  const browser = await launchBrowser()
  const fund = []
  const fejl = []
  const kraev = (ok, besked) => { fund.push(`${ok ? 'OK ' : 'RØD'} ${besked}`); if (!ok) fejl.push(besked) }
  try {
    const context = await browser.newContext({ viewport: MOBILE })
    // Telefonen melder offline (navigator.onLine), også efter genindlæsning, så længe prøven siger det.
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'onLine', { configurable: true, get: () => sessionStorage.getItem('e2e-4155-offline') !== '1' })
    })
    const page = await context.newPage()
    const browserfejl = []
    page.on('pageerror', err => browserfejl.push(err.message))
    await login(page)
    await page.getByRole('button', { name: /Start dagens pas/ }).first().click()
    await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ timeout: 15000 })
    const foer = egne().length
    await skud(page, 'foer')

    // 1. Nettet slukkes, tre sæt logges.
    await context.setOffline(true)
    await page.evaluate(() => { sessionStorage.setItem('e2e-4155-offline', '1'); window.dispatchEvent(new Event('offline')) })
    for (let n = 1; n <= 3; n++) {
      await logKnap(page).click({ timeout: 10000 }).catch(async e => {
        await skud(page, `fejl-saet-${n}`)
        console.log('KNAPPER', n, (await page.getByRole('button').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30).join(' | '))
        console.log('TEKST', (await tekst(page)).slice(0, 900))
        throw e
      })
      await page.getByText(`Sæt ${n + 1} af 4`, { exact: true }).waitFor({ timeout: 15000 }).catch(() => {})
      await page.waitForTimeout(400)
    }
    await page.waitForTimeout(9000)
    const offlineTekst = await tekst(page)
    await skud(page, 'offline-tre-saet')
    kraev(egne().length === foer, `uden net når intet mocken (${foer} -> ${egne().length})`)
    kraev(VENTER.test(offlineTekst), 'passet viser "venter på net" uden net')
    const lager = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('entropi_offline_sets:')).map(k => Object.keys(JSON.parse(localStorage.getItem(k) || '{}')).length))
    kraev(lager.reduce((a, b) => a + b, 0) === 3, `tre sæt ligger i telefonens kø (${lager.join(',') || 'ingen'})`)

    // 2. Genindlæsning helt offline: dev-serveren kan ikke nås (ingen service worker i dev). Kun observeret.
    const raaReload = await page.reload({ timeout: 8000 }).then(() => 'siden kom igen').catch(e => e.message.split('\n')[0])
    fund.push(`INFO genindlæsning med hele browseren offline: ${raaReload}`)

    // 3a. Kold genindlæsning helt uden net (siden fra cache, telefonen melder offline, Supabase kan ikke nås).
    // Hjem viser bevidst "Programmet er ikke tilgængeligt" (ordre 4106, Marcs valg); kun køen kræves bevaret her.
    let blokeret = 'alt'
    const skriv = req => req.url().includes('/rest/v1/exercise_logs') && req.method() !== 'GET'
    await context.route(`http://127.0.0.1:${MOCK_PORT}/**`, route =>
      blokeret === 'alt' || (blokeret === 'skriv' && skriv(route.request())) ? route.abort('internetdisconnected') : route.fallback())
    await context.setOffline(false)
    await page.goto(APP_URL, { timeout: 90000 })
    await page.getByText(/Dit overblik|Programmet er ikke tilgængeligt|Dagens pas/).first().waitFor({ timeout: 45000 }).catch(() => {})
    await page.waitForTimeout(3000)
    const koldTekst = await tekst(page)
    await skud(page, 'genindlaest-helt-uden-net')
    fund.push(`INFO kold genindlæsning uden net: ${(koldTekst.match(/(Programmet er ikke tilgængeligt|Start dagens pas|Åbn dagens pas|Kunne ikke indlæse[^.]{0,30}|Ingen forbindelse[^.]{0,60})/gi) ?? []).slice(0, 4).join(' | ')}`)
    const koeKold = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('entropi_offline_sets:')).map(k => Object.keys(JSON.parse(localStorage.getItem(k) || '{}')).length).reduce((a, b) => a + b, 0))
    kraev(koeKold === 3, `de tre sæt ligger stadig i køen efter kold genindlæsning uden net (${koeKold})`)
    kraev(egne().length === foer, 'stadig intet i mocken')

    // 3b. Genindlæsning med svagt net: planen kan læses, men sæt kan ikke sendes. Passet åbnes og viser køen.
    blokeret = 'skriv'
    await page.evaluate(() => sessionStorage.removeItem('e2e-4155-offline'))
    await page.goto(APP_URL, { timeout: 90000 })
    const aabn = page.getByRole('button', { name: /^(Åbn dagens pas|Start dagens pas)$/ }).first()
    await aabn.waitFor({ timeout: 45000 }).catch(() => {})
    await aabn.click({ timeout: 5000 }).catch(e => fund.push(`INFO passet kunne ikke åbnes: ${e.message.split(String.fromCharCode(10))[0]}`))
    await page.getByText('Sæt 4 af 4', { exact: true }).waitFor({ timeout: 15000 }).catch(() => {})
    await page.waitForTimeout(3000)
    const genTekst = await tekst(page)
    await skud(page, 'genindlaest-svagt-net')
    fund.push(`INFO efter genindlæsning med svagt net: ${(genTekst.match(/(Sæt \d af \d|\d sæt venter på net[^.]{0,40})/gi) ?? []).slice(0, 4).join(' | ')}`)
    kraev(/3 sæt venter på net/.test(genTekst), 'efter genindlæsning viser passet "3 sæt venter på net"')
    kraev(/Sæt 4 af 4/.test(genTekst), 'passet fortsætter ved sæt 4 efter genindlæsning')
    kraev(egne().length === foer, 'stadig intet i mocken før nettet er tilbage')

    // 4. Nettet tændes igen.
    blokeret = 'nej'
    await context.unroute(`http://127.0.0.1:${MOCK_PORT}/**`)
    await page.evaluate(() => { sessionStorage.removeItem('e2e-4155-offline'); window.dispatchEvent(new Event('online')) })
    const t0 = Date.now()
    while (Date.now() - t0 < 60000 && egne().length < foer + 3) await page.waitForTimeout(1000)
    await page.waitForTimeout(6000)
    await skud(page, 'nettet-tilbage')
    const efterTekst = await tekst(page)
    const nye = egne().slice(foer)
    const noegler = nye.map(r => `${r.exercise_id}:${r.set_number}`)
    kraev(nye.length === 3, `præcis tre nye sæt i mocken efter nettet er tilbage (${nye.length})`)
    kraev(new Set(noegler).size === noegler.length, `ingen dubletter (${noegler.join(', ')})`)
    kraev(new Set(nye.map(r => r.id)).size === nye.length, 'tre forskellige id')
    kraev(!VENTER.test(efterTekst), 'mærket "venter på net" er væk, når sættene er sendt')

    // 5. Endnu en genindlæsning må ikke sende igen.
    await page.reload({ timeout: 90000 })
    await page.waitForTimeout(12000)
    kraev(egne().length === foer + 3, `genindlæsning efter synk sender intet igen (${egne().length - foer})`)
    const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
    kraev(bredde <= 390, `ingen vandret rulning (${bredde})`)
    if (browserfejl.length) fund.push(`INFO browserfejl: ${browserfejl.slice(0, 3).join(' | ')}`)
    await context.close()
  } finally {
    await browser.close()
    await vite.stop()
    await mock.close?.()
  }
  for (const f of fund) console.log(f)
  console.log(fejl.length ? `RØD: ${fejl.length} krav fejlede` : 'GRØN: tre sæt uden net kom frem præcis én gang')
  if (fejl.length) process.exitCode = 1
}

if (import.meta.url === `file:///${process.argv[1].split(String.fromCharCode(92)).join('/')}`) main().catch(err => { console.error(err); process.exitCode = 1 })
