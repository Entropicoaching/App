// ORDRE 3773 · e2e af 3743: kopi af et pas fejler midtvejs, og det halve pas slettes (eller kan ikke slettes); ugenummer over 2147483647.
// Koersel: E2E_VITE_PORT=5773 E2E_MOCK_PORT=8973 VITE_SUPABASE_URL=http://127.0.0.1:8973 node e2e/coach-slet-halvt-pas-3773.spec.mjs
import assert from 'node:assert/strict'
import { COACH_USER, ATHLETE_USER, ATHLETE_ID, WEEK_ID } from './fixtures.mjs'
import { createMockSupabase } from './mock-supabase.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { seed } from './coach-ret-uge-maal-2500.mjs'
const BILLEDE = process.env.E2E_BILLEDE
const MAAL_UGE = '44444444-4444-4444-8444-444444444445'
const SLET_RUTE = /\/rest\/v1\/sessions\?id=eq\./
const idag = () => { const d = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Copenhagen' }).format(new Date()) + 'T00:00:00Z'); return (d.getUTCDay() + 6) % 7 }
// Uge 1 (forrige uge) er kilden; uge 2 (denne uge) er tom og er målet for kopien.
const frisk = () => {
  const s = seed(); const t = s.tables
  const mandag = new Date(t.weeks[0].start_date + 'T00:00:00Z'); const forrige = new Date(mandag.getTime() - 7 * 864e5).toISOString().slice(0, 10)
  t.weeks = [
    { id: WEEK_ID, athlete_id: ATHLETE_ID, week_number: 1, block_name: 'Base', start_date: forrige },
    { id: MAAL_UGE, athlete_id: ATHLETE_ID, week_number: 2, block_name: 'Base', start_date: mandag.toISOString().slice(0, 10) },
  ]
  t.sessions.forEach(x => { x.weekday = idag() })
  return s
}
const s0 = frisk(); const mock = createMockSupabase({ users: s0.users, tables: structuredClone(s0.tables) }); await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser()
const nulstil = () => { const s = frisk(); for (const [t, rows] of Object.entries(s.tables)) mock.table(t).splice(0, mock.table(t).length, ...structuredClone(rows)) }
const fejlInj = (pathPrefix, method) => fetch(`http://127.0.0.1:${MOCK_PORT}/__e2e/fault`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pathPrefix, method, mode: '500', times: 1 }) })
const tema = (p, v) => p.evaluate(t => (t === 'lys' ? document.documentElement.setAttribute('data-tema', 'lys') : document.documentElement.removeAttribute('data-tema')), v)
async function log(bruger, vent, navn) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: navn === 'lys' ? 'light' : 'dark' }); const page = await ctx.newPage(); page.setDefaultTimeout(60000)
  const fejl = []; page.on('pageerror', e => fejl.push(e.message))
  await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 120000 }); await page.evaluate(() => { try { localStorage.clear() } catch {} }); await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 120000 })
  await page.locator('#athlete-auth-email').fill(bruger.email); await page.locator('#athlete-auth-password').fill(bruger.password)
  await page.getByRole('button', { name: 'Log ind' }).click(); await page.locator(vent).first().waitFor({ timeout: 60000 }); await tema(page, navn)
  return { ctx, page, fejl }
}
async function coachAabn(navn) {
  const c = await log(COACH_USER, '[data-coach-idag]', navn)
  await c.page.getByRole('button', { name: 'Åbn programmet for Testatlet' }).first().click()
  return c
}
// Åbner uge 1 og dens første pas, trykker Kopiér og vælger uge 2 i vælgeren.
async function kopier(page) {
  const dag = page.getByRole('button', { name: 'Dag 1 Squat', exact: true }).last()
  if (!(await dag.count())) await page.getByRole('button', { name: 'Uge 1', exact: true }).first().click()
  await dag.waitFor(); if ((await dag.getAttribute('aria-expanded')) !== 'true') await dag.click()
  await page.getByRole('button', { name: 'Kopiér', exact: true }).first().click()
  await page.getByLabel('Kopiér Dag 1 Squat til uge').selectOption({ value: MAAL_UGE })
}
async function atletTekst(navn) {
  const { ctx, page } = await log(ATHLETE_USER, 'body', navn)
  await page.locator('#athlete-auth-email').waitFor({ state: 'detached' }); await page.waitForFunction(() => document.body.innerText.trim().length > 40 && !/henter dataene/i.test(document.body.innerText), null, { timeout: 120000 }); await page.waitForTimeout(2000); const tekst = await page.evaluate(() => document.body.innerText)
  if (BILLEDE) await page.screenshot({ path: BILLEDE.replace('.png', `-atlet-${navn}.png`) })
  const bred = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth, [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).slice(0, 4).map(e => `${e.tagName}.${String(e.className).slice(0, 30)} "${(e.innerText || '').slice(0, 40)}" ${Math.round(e.getBoundingClientRect().right)}`)])
  assert.ok(bred[0] <= bred[1], `atlet ${navn}: intet vandret overløb (scrollWidth ${bred[0]})`)
  await ctx.close(); return tekst
}
const pasIMaal = () => mock.table('sessions').filter(x => x.week_id === MAAL_UGE)
try {
  for (const navn of ['lys', 'moerk']) {
    // (a) kopien fejler midtvejs, det halve pas slettes: coachen ser en dansk linje, intet pas i ugen, atleten ser intet
    nulstil()
    let c = await coachAabn(navn); await fejlInj('/rest/v1/exercises', 'POST')
    await kopier(c.page)
    await c.page.getByText('Passet blev ikke kopieret. Prøv igen.').waitFor({ timeout: 10000 })
    assert.equal(pasIMaal().length, 0, `${navn} (a): det halve pas er slettet`)
    if (BILLEDE && navn === 'lys') await c.page.screenshot({ path: BILLEDE.replace('.png', '-a.png') })
    assert.deepEqual(c.fejl, [], `${navn} (a): ingen pageerror`); await c.ctx.close()
    let t = await atletTekst(navn)
    assert.ok(!/Dag 1 Squat/.test(t), `${navn} (a): atleten ser ikke det halve pas efter genindlæsning`)
    // (b) sletningen rammer 0 rækker: dansk linje, passet huskes, nyt forsøg fylder samme pas
    nulstil()
    c = await coachAabn(navn); await fejlInj('/rest/v1/exercises', 'POST')
    await c.page.route(SLET_RUTE, r => r.request().method() === 'DELETE' ? r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }) : r.fallback())
    await kopier(c.page)
    await c.page.getByText('Passet blev kun oprettet uden øvelser. Prøv igen, så fyldes samme pas.').waitFor({ timeout: 10000 })
    assert.equal(pasIMaal().length, 1, `${navn} (b): passet ligger tilbage fordi sletningen ramte 0 rækker`)
    const halvId = pasIMaal()[0].id
    if (BILLEDE && navn === 'moerk') await c.page.screenshot({ path: BILLEDE.replace('.png', '-b.png') })
    await c.page.unroute(SLET_RUTE)
    await kopier(c.page); await c.page.waitForTimeout(1500)
    assert.equal(pasIMaal().length, 1, `${navn} (b): nyt forsøg laver ikke et pas mere`)
    assert.equal(pasIMaal()[0].id, halvId, `${navn} (b): samme pas genbruges`)
    assert.equal(mock.table('exercises').filter(e => e.session_id === halvId).length, 4, `${navn} (b): passet er fyldt med 4 øvelser`)
    assert.deepEqual(c.fejl, [], `${navn} (b): ingen pageerror`); await c.ctx.close()
    t = await atletTekst(navn)
    assert.match(t, /Squat/, `${navn} (b): atleten ser det fyldte pas`)
    // (c) ugenummer over grænsen giver dansk linje, 2147483647 gemmes
    nulstil()
    c = await coachAabn(navn)
    const uger = mock.table('weeks').length
    await c.page.getByRole('button', { name: '+ Ny uge' }).click()
    await c.page.getByLabel('Uge nr.').fill('2147483648')
    await c.page.getByRole('button', { name: 'Tilføj uge' }).click()
    await c.page.getByText('Ugenummeret skal være et helt tal fra 1 til 2147483647, som ikke er brugt.').waitFor({ timeout: 10000 })
    assert.equal(mock.table('weeks').length, uger, `${navn} (c): ingen uge oprettet`)
    assert.ok(await c.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${navn} (c): intet vandret overløb`)
    if (BILLEDE && navn === 'lys') await c.page.screenshot({ path: BILLEDE.replace('.png', '-c.png') })
    await c.page.getByLabel('Uge nr.').fill('2147483647')
    await c.page.getByRole('button', { name: 'Tilføj uge' }).click(); await c.page.waitForTimeout(1500)
    assert.equal(mock.table('weeks').length, uger + 1, `${navn} (c): 2147483647 gemmes`)
    assert.deepEqual(c.fejl, [], `${navn} (c): ingen pageerror`); await c.ctx.close()
    console.log(`${navn}: a, b og c OK`)
  }
  console.log('coach-slet-halvt-pas-3773: OK')
} catch (e) { console.error(e); process.exitCode = 1 } finally { await browser.close().catch(() => {}); await vite.stop().catch(() => {}); await mock.close().catch(() => {}) }
