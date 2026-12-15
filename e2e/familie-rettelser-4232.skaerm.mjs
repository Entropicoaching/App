// ORDRE 4232: rettelserne fra 4191's KONTROL i appen mod mocken, 390 px.
// 1. Coachen trykker Lav første uge, og gemningen af versionerne fejler (injiceret fejl): én tydelig besked, intet udkast
//    står tilbage (planerne arkiveret), og næste tryk laver hele ugen. Efter Send står rådet til coachen ikke på ugen.
// 2. Familien: før husstanden står Fælles nederst; efter Invitér (husstanden oprettes) står Fælles øverst under Kost.
// Kun syntetiske navne. Kør: E2E_VITE_PORT=5432 E2E_MOCK_PORT=8432 VITE_SUPABASE_URL=http://127.0.0.1:8432 node e2e/familie-rettelser-4232.skaerm.mjs <billedmappe>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, MOCK_PORT } from './harness.mjs'
import { familieSeed, taeller, nySide, logInd, tekst, vandret } from './familie-start-4191.foer.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4232'
mkdirSync(OUT, { recursive: true })
const krav = (ok, t) => { if (!ok) throw new Error(t) }
const fault = body => fetch(`http://127.0.0.1:${MOCK_PORT}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

// Fælles før Kost i dag i dokumentet?
const faellesFoerst = page => page.evaluate(() => {
  const f = document.querySelector('section[aria-label="Fælles"]'), k = document.querySelector('[aria-label="Kost i dag"]')
  if (!f || !k) return null
  return Boolean(f.compareDocumentPosition(k) & Node.DOCUMENT_POSITION_FOLLOWING)
})
async function tilKost(page, t, hvem) {
  await t.tryk(`${hvem}: fanen Kost`, () => page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 30000 }))
  await page.getByRole('region', { name: 'Kost i dag' }).waitFor({ state: 'visible', timeout: 30000 })
  await page.getByRole('region', { name: 'Fælles', exact: true }).waitFor({ timeout: 30000 })
  await page.waitForTimeout(1500)
}

async function main() {
  const vite = await startVite()
  const browser = await launchBrowser()
  const { users, tables } = familieSeed()
  const mock = createMockSupabase({ users, tables })
  await mock.listen(MOCK_PORT)
  const ctxC = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const fejl = [], log = [], ud = {}
  const t = taeller(log)
  try {
    // 1. Coachen, 390 px.
    const c = await nySide(ctxC, fejl)
    await logInd(c, COACH_USER, t, 'Coach')
    await c.locator('[data-coach-idag]').waitFor({ timeout: 20000 })
    await t.tryk('Coach: Åbn programmet for Forælder A', () => c.getByRole('button', { name: 'Åbn programmet for Forælder A' }).click())
    await t.tryk('Coach: Kost & mål', () => c.getByRole('button', { name: /Kost & mål/ }).first().click())
    const sektion = c.locator('[data-foerste-uge]').first()
    await sektion.waitFor({ timeout: 30000 })
    await c.waitForTimeout(600)
    if (!(await sektion.locator('[data-praef-skema]').evaluate(d => d.open))) await t.tryk('Coach: Udfyld kostønskerne', () => sektion.locator('[data-praef-skema] summary').click())
    await sektion.getByLabel('Kan lide', { exact: true }).waitFor({ state: 'visible', timeout: 15000 })
    await t.tryk('Coach: kan lide', () => sektion.getByLabel('Kan lide', { exact: true }).fill('kylling, dansk'))
    await t.tryk('Coach: kan ikke lide', () => sektion.getByLabel('Kan ikke lide', { exact: true }).fill('svampe'))
    await t.tryk('Coach: allergi fisk', () => sektion.getByLabel('Allergi: fisk').check())
    await t.tryk('Coach: budget', () => sektion.getByLabel('Budget pr. uge i kr').fill('1800'))
    await t.tryk('Coach: tid', () => sektion.getByLabel('Tid pr. dag i minutter').fill('45'))
    await t.tryk('Coach: 5 måltider', () => sektion.getByLabel('5 måltider om dagen').check())
    await t.tryk('Coach: Gem kostønsker', () => sektion.getByRole('button', { name: 'Gem kostønsker' }).click())
    await sektion.locator('[data-kost-praeferencer="svaret"]').waitFor({ state: 'attached', timeout: 15000 })
    await c.waitForTimeout(400)
    // Versionerne fejler én gang (som en afbrudt forbindelse midt i gemningen).
    const svar = await fault({ pathPrefix: '/rest/v1/kostplan_v1_versions', method: 'POST', mode: '500', times: 1 })
    krav(svar.ok, 'fejlen kunne ikke lægges i mocken')
    await t.tryk('Coach: Lav første uge (udkast), fejler', () => sektion.locator('[data-lav-foerste-uge]').click())
    const alert = sektion.getByRole('alert')
    await alert.waitFor({ timeout: 60000 })
    await c.waitForTimeout(400)
    ud.fejlbesked = await tekst(alert)
    await alert.scrollIntoViewIfNeeded()
    await c.screenshot({ path: join(OUT, 'coach-390-fejlbesked.png') })
    ud.efterFejl = { planer: mock.table('kostplan_v1_plans').map(p => p.status).join(','), versioner: mock.table('kostplan_v1_versions').length }
    ud.udkastEfterFejl = await c.locator('[data-claude-week="udkast"]').count()
    // Prøv igen: hele ugen.
    await t.tryk('Coach: Lav første uge (udkast), igen', () => sektion.locator('[data-lav-foerste-uge]').click())
    await c.locator('[data-claude-week="udkast"]').first().waitFor({ timeout: 60000 })
    await c.waitForTimeout(600)
    ud.udkast = (await tekst(c.locator('[data-claude-week="udkast"]').first())).slice(0, 300)
    ud.versioner = mock.table('kostplan_v1_versions').length
    await t.tryk('Coach: Send uge til atleten', () => c.locator('[data-claude-week="udkast"]').first().getByRole('button', { name: 'Send uge til atleten' }).click())
    await c.locator('[data-claude-week="sendt"]').first().waitFor({ timeout: 30000 })
    await c.waitForTimeout(400)
    ud.sendt = (await tekst(c.locator('[data-claude-week="sendt"]').first())).slice(0, 300)
    ud.gemtBegrundelse = [...new Set(mock.table('kostplan_v1_versions').map(v => v.rationale))].join(' || ')
    ud.bredde390c = await vandret(c)
    // 2. Familien (A), 390 px.
    const a = await nySide(ctxA, fejl)
    await logInd(a, ATHLETE_USER, t, 'A')
    await tilKost(a, t, 'A')
    ud.foerHusstand = await faellesFoerst(a)
    const fA = a.getByRole('region', { name: 'Fælles', exact: true })
    await fA.scrollIntoViewIfNeeded()
    await t.tryk('A: Åbn Fælles', () => fA.getByRole('button', { name: 'Åbn Fælles' }).click())
    await t.tryk('A: Invitér (uden e-mail)', () => fA.getByRole('button', { name: 'Invitér' }).click())
    await fA.getByLabel('Ny kode').waitFor({ timeout: 15000 })
    await t.tryk('A: åbner appen igen', () => a.reload())
    await tilKost(a, t, 'A')
    ud.efterHusstand = await faellesFoerst(a)
    await a.evaluate(() => window.scrollTo(0, 0))
    await a.getByRole('region', { name: 'Fælles', exact: true }).scrollIntoViewIfNeeded()
    await a.waitForTimeout(400)
    await a.screenshot({ path: join(OUT, 'familie-390-kost-faelles-oeverst.png') })
    ud.bredde390a = await vandret(a)
    log.push(`Tryk i alt: ${t.antal}`)
    for (const [k, v] of Object.entries(ud)) log.push(`   ${k}: ${typeof v === 'string' ? v.slice(0, 500) : JSON.stringify(v)}`)
    const sidefejl = fejl.filter(f => !/^500 POST .*kostplan_v1_versions/.test(f))
    log.push(`Sidefejl (uden den injicerede 500): ${JSON.stringify(sidefejl)}`)
    krav(/Ugen blev ikke gemt\. Intet er gemt, så du kan trykke Lav første uge igen\./.test(ud.fejlbesked), 'fejlbeskeden: ' + ud.fejlbesked)
    krav(ud.efterFejl.versioner === 0 && /^arkiveret(,arkiveret){6}$/.test(ud.efterFejl.planer), 'halve dage efter fejl: ' + JSON.stringify(ud.efterFejl))
    krav(ud.udkastEfterFejl === 0, 'der står et udkast efter fejlen')
    krav(ud.versioner === 7, 'anden gang blev ugen ikke hel: ' + ud.versioner)
    krav(/Ret dagene og send ugen\./.test(ud.udkast), 'rådet mangler i udkastet')
    krav(!/Ret dagene/.test(ud.sendt), 'rådet står på den sendte uge: ' + ud.sendt)
    krav(!/Ret dagene/.test(ud.gemtBegrundelse), 'rådet er gemt på versionen: ' + ud.gemtBegrundelse)
    krav(ud.foerHusstand === false, 'Fælles stod ikke nederst før husstanden')
    krav(ud.efterHusstand === true, 'Fælles står ikke øverst for familien')
    krav(ud.bredde390c <= 391 && ud.bredde390a <= 391, 'vandret rulning ved 390')
    krav(!sidefejl.length, 'Sidefejl: ' + sidefejl.join('; '))
    log.push('ALLE KRAV OPFYLDT')
  } catch (err) {
    log.push(`FEJL i scriptet: ${err.message}`)
    for (const [navn, ctx] of [['a', ctxA], ['c', ctxC]]) for (const page of ctx.pages()) await page.screenshot({ path: join(OUT, `fejl-${navn}.png`), fullPage: true }).catch(() => {})
    throw err
  } finally {
    writeFileSync(join(OUT, 'tryk.txt'), log.join('\n') + '\n')
    process.stdout.write(log.join('\n') + '\n')
    await ctxA.close(); await ctxC.close(); await browser.close(); await mock.close().catch(() => {}); await vite.stop()
  }
}

main().catch(err => { console.error(err); process.exit(1) })
