// 3564: atletens maaltidslog, slet og fortryd (390 px, lys og moerk, mod mocken, syntetiske data).
// Dagslinjen og totalen passer efter hvert trin; mocken svarer 500 paa foerste sletning: én dansk fejl, raekken staar.
// Kør: node e2e/kost-slet-fortryd-3564.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, ATHLETE_USER, ATHLETE_ID, kostPakkeTilAtlet } from './fixtures.mjs'
import { startVite, launchBrowser, chromium, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'

const MOBILE = { width: 390, height: 844 }
const tal = tekst => (tekst.match(/\d+(?:[.,]\d+)?/g) || []).map(t => Number(t.replace(',', '.')))

export async function runSletFortryd(page, mock, today, outDir = OUT_DIR, tema = 'moerk') {
  await page.goto(APP_URL)
  await page.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 20000 })
  const kost = page.getByRole('region', { name: 'Kost i dag' })
  await kost.waitFor({ state: 'visible', timeout: 20000 })
  await page.evaluate(v => (v === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), tema)
  const idag = () => mock.table('meal_logs').filter(r => r.athlete_id === ATHLETE_ID && r.date === today)
  const sum = k => Math.round(idag().reduce((n, r) => n + (Number(r[k]) || 0), 0))
  // Dagslinjen skal vise de to foerste tal = kcal og protein i databasen.
  const passer = async trin => {
    await page.waitForFunction(([kcal, prot]) => {
      const t = document.querySelector('[data-kost-i-dag-tal]')?.textContent || ''
      const n = (t.match(/\d+(?:[.,]\d+)?/g) || []).map(x => Number(x.replace(',', '.')))
      return n[0] === kcal && n[1] === prot
    }, [sum('kcal'), sum('protein')], { timeout: 15000 }).catch(async () => {
      const t = await kost.locator('[data-kost-i-dag-tal]').textContent()
      throw new Error(`${trin}: dagslinjen "${t}" passer ikke til databasen (${sum('kcal')} kcal, ${sum('protein')} g protein)`)
    })
  }
  const foer = idag().length
  for (const navn of ['skyr naturel', 'banan']) {
    await kost.getByRole('searchbox').fill(navn)
    await kost.getByRole('group', { name: 'Forslag' }).getByRole('button').first().click()
    await kost.getByRole('button', { name: /^Log /, exact: false }).last().click()
    await page.waitForFunction(() => document.body.innerText.includes('gemt.'), null, { timeout: 15000 })
  }
  if (idag().length !== foer + 2) throw new Error(`Skulle have ${foer + 2} rækker, fik ${idag().length}`)
  await passer('efter logning')
  const kcalMed = sum('kcal')
  const bredde = await page.evaluate(() => document.documentElement.scrollWidth)
  if (bredde > MOBILE.width + 1) throw new Error(`Vandret scroll på 390 px: ${bredde}px`)
  await page.screenshot({ path: join(outDir, `3564-logget-${tema}.png`), fullPage: true })

  const knap = kost.getByRole('button', { name: /^Fjern måltid:/ }).first()
  await knap.waitFor({ timeout: 15000 })
  const navn = (await knap.getAttribute('aria-label')).replace('Fjern måltid: ', '')
  // Mocken svarer fejl én gang på sletning: én dansk fejl, rækken staar, tallene uaendrede.
  await fetch(`http://127.0.0.1:${MOCK_PORT}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pathPrefix: '/rest/v1/meal_logs', method: 'DELETE', mode: '500', times: 1 }) })
  await knap.click()
  await kost.getByText(`${navn} blev ikke fjernet. Det er stadig gemt.`).waitFor({ timeout: 15000 })
  const fejlTekster = await kost.getByText(/blev ikke fjernet/).count()
  if (fejlTekster !== 1) throw new Error(`Skulle vise én fejl, fandt ${fejlTekster}`)
  if (idag().length !== foer + 2) throw new Error('Rækken skulle stå efter mislykket sletning')
  if (sum('kcal') !== kcalMed) throw new Error('Totalen skulle være uændret efter mislykket sletning')
  await passer('efter mislykket sletning')
  await knap.waitFor({ timeout: 15000 })
  await page.screenshot({ path: join(outDir, `3564-slet-fejl-${tema}.png`), fullPage: true })

  // Sletning lykkes, dagslinjen falder, Fortryd lægger rækken tilbage.
  await knap.click()
  await kost.getByText(`${navn} er fjernet.`).waitFor({ timeout: 15000 })
  if (idag().length !== foer + 1 || idag().some(r => r.meal === navn)) throw new Error('Kun den ene række skulle være væk')
  if (sum('kcal') >= kcalMed) throw new Error('Totalen skulle være faldet')
  await passer('efter sletning')
  await kost.getByRole('button', { name: 'Fortryd', exact: true }).click()
  await kost.getByText(`${navn} er sat tilbage.`).waitFor({ timeout: 15000 })
  if (idag().length !== foer + 2) throw new Error('Fortryd skulle lægge rækken tilbage')
  if (sum('kcal') !== kcalMed) throw new Error('Totalen skulle være som før sletning efter fortryd')
  await passer('efter fortryd')
  await page.screenshot({ path: join(outDir, `3564-fortryd-${tema}.png`), fullPage: true })
  return { tema, foer, kcal: kcalMed, tal: tal(await kost.locator('[data-kost-i-dag-tal]').textContent()).slice(0, 2) }
}

async function main() {
  const s = buildSeed({ now: new Date() })
  kostPakkeTilAtlet(s.tables)
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date())
  const vite = await startVite()
  const browser = await launchBrowser().catch(() => chromium.launch({ headless: true, channel: 'msedge' }))
  let fejl = null
  try {
    for (const tema of ['lys', 'moerk']) {
      const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) })
      await mock.listen(MOCK_PORT)
      const page = await browser.newPage({ viewport: MOBILE })
      const errors = []
      page.on('pageerror', err => errors.push(err.message))
      try {
        const r = await runSletFortryd(page, mock, today, OUT_DIR, tema)
        if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
        console.log(JSON.stringify(r))
      } finally { await page.close(); await mock.close?.() }
    }
  } catch (e) { fejl = e } finally { await browser.close(); await vite.stop() }
  if (fejl) throw fejl
}

if (import.meta.url === `file:///${process.argv[1].split(String.fromCharCode(92)).join("/")}`) main().catch(err => { console.error(err); process.exitCode = 1 })
