// ORDRE 4494 (4484 fund 2): coachen ser 4471s måltidslinje ("Atleten kan vælge mellem 2 retter på 1 dag") over
// "Aktivér for atleten" i kostplan-editoren, og linjen passer til de retter, Aktivér skriver. 390 px, mock, kun syntetisk "Atlet W".
// Kør: E2E_VITE_PORT=5494 E2E_MOCK_PORT=8494 VITE_SUPABASE_URL=http://127.0.0.1:8494 BILLED_MAPPE=<mappe> node e2e/kost-aktiver-linje-4494.spec.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { createMockSupabase } from './mock-supabase.mjs'
import { COACH_USER } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, OUT_DIR, MOCK_PORT } from './harness.mjs'
import { seed as grundSeed } from './kost-set-paa-main.spec.mjs'

const OUT = process.env.BILLED_MAPPE || OUT_DIR
mkdirSync(OUT, { recursive: true })
const MOBILE = { width: 390, height: 844 }
const plus = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const krav = (ok, tekst) => { if (!ok) throw new Error(tekst) }

const vite = await startVite(), browser = await launchBrowser(), errors = [], ud = {}
let fejl = null
try {
  const s = grundSeed(); Object.assign(s.tables.athletes[0], { age: 30, bodyweight: 80, goal: 'maintain' })
  for (const name of ['kost_valg_v1_alternativer', 'kost_valg_v1_valg', 'kost_oensker_v1']) s.tables[name] = s.tables[name] ?? []
  const imorgen = plus(s.today, 1)
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
  try {
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: 'dark' }), c = await cctx.newPage(); c.setDefaultTimeout(240000)
    await c.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ingen Notification */ } })
    c.on('pageerror', e => errors.push(`coach: ${e.message}`))
    await c.goto(APP_URL); await c.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await c.goto(APP_URL)
    await c.locator('#athlete-auth-email').fill(COACH_USER.email); await c.locator('#athlete-auth-password').fill(COACH_USER.password)
    await c.getByRole('button', { name: 'Log ind' }).click()
    await c.locator('[data-coach-idag]').waitFor({ timeout: 240000 })
    await c.getByRole('button', { name: 'Åbn programmet for Atlet W' }).click(); await c.getByRole('button', { name: /Kost & mål/ }).first().click()
    const li = c.locator(`li[data-day="${imorgen}"]`)
    await li.locator('summary').click(); await li.getByRole('button', { name: 'Ret denne dag' }).click()
    await li.getByRole('button', { name: 'Flere rettelser i kostplan-editoren' }).click()
    await c.locator('input[name="maintenanceKcal"]').waitFor()
    for (let mi = 0; mi < 3; mi++) {
      await c.locator(`select[name="template-food-${mi}-0"]`).selectOption('')
      await c.locator(`input[name="template-minGrams-${mi}-0"]`).fill('')
      await c.locator(`input[name="template-maxGrams-${mi}-0"]`).fill('')
    }
    await c.locator('form:has(select[name="maaltidstal"])').getByRole('button', { name: 'Generér forslag' }).click()
    await c.locator('[data-valg-retter]').first().waitFor({ timeout: 60000 })
    ud.retter = await c.locator('[data-valg-retter]').evaluateAll(el => el.map(e => Number(e.getAttribute('data-valg-retter'))))
    await c.getByRole('button', { name: 'Gem som kladde' }).and(c.locator(':enabled')).waitFor()
    await c.getByRole('button', { name: 'Gem som kladde' }).click(); await c.getByText(/[Kk]ladde gemt/).first().waitFor()
    const aktiver = c.getByRole('button', { name: 'Aktivér for atleten' })
    await aktiver.and(c.locator(':enabled')).waitFor()
    const linje = c.locator('[data-valg-linje]')
    await linje.waitFor({ timeout: 30000 })
    ud.linje = (await linje.textContent()).trim()
    krav(/^Atleten kan vælge mellem \d( til \d)? retter på 1 dag$/.test(ud.linje), `coach: linjen er "${ud.linje}"`)
    const lav = Math.min(...ud.retter), hoej = Math.max(...ud.retter)
    krav(ud.linje === `Atleten kan vælge mellem ${lav === hoej ? lav : `${lav} til ${hoej}`} retter på 1 dag`, `coach: linjen passer ikke til ${ud.retter}`)
    // Linjen står lige over knapperne med Aktivér.
    const [lb, kb] = [await linje.boundingBox(), await aktiver.boundingBox()]
    krav(lb && kb && lb.y + lb.height <= kb.y + 1 && kb.y - (lb.y + lb.height) < 120, `coach: linjen står ikke over Aktivér (${lb?.y}, ${kb?.y})`)
    await linje.evaluate(el => el.scrollIntoView({ block: 'center' })); await c.waitForTimeout(300)
    await c.screenshot({ path: `${OUT}/c1-editor-aktiver-linje-390.png` })
    ud.coachBredde = await c.evaluate(() => document.documentElement.scrollWidth)
    await aktiver.click()
    await c.getByText('Planen er aktiveret for atleten. Atleten kan vælge mellem retterne.').waitFor({ timeout: 60000 })
    ud.linjeEfter = await linje.count()
    krav(ud.linjeEfter === 0, 'coach: linjen står stadig efter aktivering')
    const alt = mock.table('kost_valg_v1_alternativer')
    const pr = new Map(); for (const a of alt) pr.set(a.maaltid_nr, (pr.get(a.maaltid_nr) ?? 0) + 1)
    ud.skrevet = [...pr.values()]
    krav(ud.skrevet.length === ud.retter.length && Math.min(...ud.skrevet) === lav && Math.max(...ud.skrevet) === hoej,
      `mock: skrevne retter ${ud.skrevet} passer ikke til linjen`)
    krav(ud.coachBredde <= MOBILE.width + 1, `vandret rul: coach ${ud.coachBredde}`)
    await cctx.close()
  } finally { await mock.close?.() }
  ud.brud = errors.length
  if (errors.length) throw new Error('browserfejl: ' + errors.join('; '))
  console.log(JSON.stringify(ud))
  console.log('BRUD 0')
  console.log('RESULTAT: PASS')
} catch (e) { fejl = e; console.log(JSON.stringify(ud)); console.log('RESULTAT: FAIL') } finally {
  writeFileSync(`${OUT}/resultat.json`, JSON.stringify({ ...ud, fejl: fejl?.message ?? null }, null, 1))
  await browser.close(); await vite.stop()
}
if (fejl) { console.error(fejl); process.exitCode = 1 }
