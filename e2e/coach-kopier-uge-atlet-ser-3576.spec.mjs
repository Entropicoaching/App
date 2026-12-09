// ORDRE 3576: coachen kopierer seneste uge til naeste uge (dobbelttryk), retter ét pas og gemmer; atleten ser ugen med rettelsen
// og har Auto-udfyld kun i den aktuelle uge (3536). Mock, syntetiske data, 390x844.
// Koersel: E2E_SCHEME=light|dark E2E_VITE_PORT=5576 E2E_MOCK_PORT=8976 VITE_SUPABASE_URL=http://127.0.0.1:8976 node e2e/coach-kopier-uge-atlet-ser-3576.spec.mjs
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, COACH_USER, WEEK_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'

const MOBILE = { width: 390, height: 844 }
const SCHEME = process.env.E2E_SCHEME === 'dark' ? 'dark' : 'light'

async function main() {
  const s = seed()
  const mock = createMockSupabase({ users: s.users, tables: structuredClone(s.tables) }); await mock.listen(MOCK_PORT)
  const vite = await startVite(); const browser = await launchBrowser()
  const brud = []
  try {
    const varm = await browser.newPage(); await varm.goto(APP_URL, { waitUntil: 'load', timeout: 180000 }).catch(() => {}); await varm.waitForTimeout(3000); await varm.close()
    // Coach: dobbelttryk paa Kopier seneste uge, ret reps paa Squat i den nye uge.
    const cctx = await browser.newContext({ viewport: MOBILE, colorScheme: SCHEME }); const coach = await cctx.newPage(); coach.setDefaultTimeout(30000)
    const cfejl = []; coach.on('pageerror', e => cfejl.push(e.message))
    await coach.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await coach.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 120000 })
    await coach.locator('#athlete-auth-email').fill(COACH_USER.email); await coach.locator('#athlete-auth-password').fill(COACH_USER.password)
    await coach.getByRole('button', { name: 'Log ind' }).click()
    await coach.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click({ timeout: 120000 }); await coach.waitForTimeout(1500)
    const m = { overloeb: () => coach.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), ctx: cctx, fejl: cfejl }
    await coach.getByRole('button', { name: /Kopiér seneste uge/ }).dblclick(); await coach.waitForTimeout(2000)
    const uger = mock.table('weeks')
    if (uger.length !== 2) brud.push('dobbelttryk paa Kopier seneste uge gav ' + uger.length + ' uger i stedet for 2')
    const nyUge = uger.find(w => w.id !== WEEK_ID)
    const nyePas = mock.table('sessions').filter(x => x.week_id === nyUge?.id)
    if (nyePas.length !== 3) brud.push('ny uge har ' + nyePas.length + ' pas i stedet for 3')
    const squatNy = () => mock.table('exercises').find(e => e.name === 'Squat' && nyePas.some(p => p.id === e.session_id))
    const knap = coach.getByRole('button', { name: 'Dag 1 Squat', exact: true }).last()
    if ((await knap.getAttribute('aria-expanded')) !== 'true') await knap.click()
    await coach.getByRole('button', { name: 'Rediger Squat', exact: true }).last().click()
    await coach.getByLabel('Reps', { exact: true }).fill('3')
    await coach.getByRole('button', { name: 'Gem', exact: true }).last().click(); await coach.waitForTimeout(1000)
    if (squatNy()?.reps !== '3') brud.push('rettelsen blev ikke gemt i den nye uge: reps ' + squatNy()?.reps)
    const gammelReps = mock.table('exercises').find(e => e.name === 'Squat' && e.session_id !== squatNy()?.session_id && !nyePas.some(p => p.id === e.session_id))?.reps
    if (gammelReps !== '5') brud.push('aktuel uge blev rettet af en fejl: reps ' + gammelReps)
    await coach.screenshot({ path: join(OUT_DIR, `3576-${SCHEME}-coach-ny-uge.png`) })
    if (!await m.overloeb()) brud.push('coach: vandret scroll')
    await m.ctx.close()

    // Atlet: aktuel uge har Auto-udfyld, naeste uge har ikke og viser rettelsen.
    const ctx = await browser.newContext({ viewport: MOBILE, colorScheme: SCHEME }); const atlet = await ctx.newPage(); atlet.setDefaultTimeout(30000)
    const fejl = []; atlet.on('pageerror', e => fejl.push(e.message))
    await atlet.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
    await atlet.goto(APP_URL); await atlet.evaluate(() => { try { localStorage.clear() } catch { /* ignoreret */ } }); await atlet.goto(APP_URL)
    await atlet.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await atlet.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await atlet.getByRole('button', { name: 'Log ind' }).click()
    await atlet.getByRole('button', { name: 'Hjem', exact: true }).first().waitFor({ state: 'attached', timeout: 25000 })
    await atlet.waitForTimeout(1500)
    await atlet.getByRole('button', { name: 'Program', exact: true }).first().evaluate(el => el.click())
    const autoknap = atlet.getByRole('button', { name: /^Auto-udfyld/ })
    await atlet.getByRole('button', { name: 'Næste uge →' }).first().waitFor({ timeout: 15000 })
    const aabnHandlinger = async () => { const alle = atlet.locator('summary', { hasText: 'Flere handlinger for passet' }); for (let i = 0; i < await alle.count(); i++) await alle.nth(i).click(); await atlet.waitForTimeout(600) }
    const aktuelBrugt = async () => { await aabnHandlinger(); return autoknap.count() }
    const aktuelAntal = await aktuelBrugt()
    if (aktuelAntal < 1) brud.push('aktuel uge viser ingen Auto-udfyld')
    await atlet.screenshot({ path: join(OUT_DIR, `3576-${SCHEME}-atlet-aktuel.png`) })
    await atlet.getByRole('button', { name: 'Næste uge →' }).first().click(); await atlet.waitForTimeout(1200)
    await aabnHandlinger()
    await atlet.locator('h2 button[aria-expanded="false"]').first().click({ timeout: 10000 }); await atlet.waitForTimeout(800)
    const tekst = await atlet.evaluate(() => document.body.innerText)
    if (await autoknap.count() !== 0) brud.push('naeste uge viser Auto-udfyld')
    if (!/Squat[\s\S]{0,80}× 3\b/.test(tekst)) brud.push('naeste uge viser ikke Squat med den rettede reps 3')
    if (!await atlet.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)) brud.push('atlet: vandret scroll')
    await atlet.screenshot({ path: join(OUT_DIR, `3576-${SCHEME}-atlet-naeste-uge.png`) })
    if (fejl.length) brud.push('browserfejl: ' + fejl.join(' | ').slice(0, 300))
    if (m.fejl.length) brud.push('coach browserfejl: ' + m.fejl.join(' | ').slice(0, 300))
    if (process.env.DUMP) console.log(tekst)
    if (brud.length) { console.error('BRUD (' + SCHEME + '):', brud.join('; ')); process.exitCode = 1 } else console.log('coach-kopier-uge-atlet-ser-3576: OK (' + SCHEME + ')')
  } finally {
    await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {})
  }
}
main().catch(e => { console.error(e); process.exit(1) })
