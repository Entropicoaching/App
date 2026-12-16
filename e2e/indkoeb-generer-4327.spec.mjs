// 4327 (overdragelsen 14. til 15. dec.: "Kost testugen: vejning, kcal, Ugen, indkøb skal virke hver dag").
// Opdigtet "Forælder A" har en sendt kostuge (mandag til søndag, 5 måltider) og er i en familie med "Forælder B" (ingen uge).
// A åbner Indkøb ved 390 px og krydser to varer af: Torsk (kun onsdag) og Mælk (alle dage). Så laves onsdag igen og
// aktiveres: samme tre rækker som coachens aktivering skriver (planAdapter.activate: ny plan med valid_from onsdag,
// version_no 1, godkendelse 'coach'). A åbner appen igen. Indkøb skal vise den nye plans varer og mængder for hele ugen,
// ingen varer fra den gamle onsdag og intet kryds på en vare, der er væk. Familiens fælles liste følger med.
// Før 4327 læste Indkøb kun de 7 nyeste planer; med onsdag to gange var det 6 dage, ugen blev ukendt og valget faldt til 3 dage.
// Fødevarernes id følger varenavnet, som katalogets id i produktion, så samme vare er samme vare på tværs af planer.
// Kør: E2E_VITE_PORT=5327 E2E_MOCK_PORT=8327 VITE_SUPABASE_URL=http://127.0.0.1:8327 node e2e/indkoeb-generer-4327.spec.mjs [billedmappe]
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'
import { familieSeed, B_ID } from './familie-start-4191.foer.mjs'
import { fridaFood } from './frida-foedevare-4222.mjs'
import { createPlanSnapshot } from '../src/entropi2/kostplan/planSnapshot.mjs'

const OUT = process.argv[2] || 'outputs/_seneste/4327'
mkdirSync(OUT, { recursive: true })
const MANDAG = '2026-12-14', ONSDAG = '2026-12-16', NU = '2026-12-14T11:00:00Z'
const uuid = n => `43270000-0000-4000-8000-${String(n).padStart(12, '0')}`
const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10)
const ret = (aften, havre = 90) => [['Morgenmad', [['Havregryn', havre], ['Mælk', 250], ['Banan', 120]]], ['Formiddag', [['Skyr naturel', 250], ['Blåbær', 100]]],
  ['Frokost', [['Rugbrød', 160], ['Kyllingebryst', 120], ['Agurk', 100]]], ['Eftermiddag', [['Æble', 150], ['Mandler', 30], ['Mælk', 200]]], ['Aftensmad', aften]]
const MENU = {
  A: ret([['Kartofler', 300], ['Laks', 180], ['Broccoli', 200]]),
  B: ret([['Kartofler', 280], ['Oksekød hakket', 150], ['Gulerod', 150]]),
  GAMMEL: ret([['Kartofler', 300], ['Torsk', 200], ['Broccoli', 200]]),
  // Onsdag lavet igen: ny aftensmad og mindre havregryn.
  NY: ret([['Kartofler', 250], ['Kalkunbryst', 180], ['Spinat', 150]], 60),
}
const snapshot = menu => createPlanSnapshot({ goal: 'vedligehold', intensity: 0, meals: MENU[menu].map(([name, foods]) =>
  ({ name, portions: foods.map(([n, g]) => ({ grams: g, food: fridaFood(`syn:${n}`, n) })) })) })
const ugeMenu = i => i === 2 ? 'GAMMEL' : i % 2 ? 'B' : 'A'
const sum = (menuer, vare) => menuer.reduce((s, m) => s + MENU[m].flatMap(([, f]) => f).filter(([n]) => n === vare).reduce((a, [, g]) => a + g, 0), 0)
const FOER = Array.from({ length: 7 }, (_, i) => ugeMenu(i)), EFTER = FOER.map((m, i) => i === 2 ? 'NY' : m)

const { users, tables } = familieSeed(new Date(NU))
for (const a of tables.athletes) if (a.id === ATHLETE_ID) Object.assign(a, { kcal_target: 2600, protein_target: 160 })
const raekker = (planId, versionId, dato, menu, godkendt) => [
  { id: planId, athlete_id: ATHLETE_ID, valid_from: dato, status: 'godkendt' },
  { id: versionId, plan_id: planId, version_no: 1, effective_from: dato, portion_guidance: null, basis_as_of: dato,
    rationale: 'Syntetisk testuge til 4327', calculation_basis: { opskrift_ids: [null, null, null, null, null] }, ...structuredClone(snapshot(menu)) },
  { version_id: versionId, plan_id: planId, athlete_id: ATHLETE_ID, approved_at: godkendt, approval_kind: 'coach' }]
for (let i = 0; i < 7; i++) {
  const [p, v, g] = raekker(uuid(i + 1), uuid(100 + i), plus(MANDAG, i), FOER[i], plus(MANDAG, -2) + 'T10:00:00.000001Z')
  tables.kostplan_v1_plans.push(p); tables.kostplan_v1_versions.push(v); tables.kostplan_v1_approvals.push(g)
}
// A og B er allerede en familie; B har ingen sendt uge.
const HUS = uuid(900)
tables.kost_husstand_v1.push({ id: HUS, oprettet_af: ATHLETE_ID, created_at: plus(MANDAG, -7) + 'T10:00:00Z', budget_kr: null })
for (const [id, navn] of [[ATHLETE_ID, 'Forælder A'], [B_ID, 'Forælder B']]) tables.kost_husstand_medlem_v1.push({ husstand_id: HUS, athlete_id: id, navn, status: 'accepteret',
  joined_at: plus(MANDAG, -7) + 'T10:00:00Z', left_at: null, kcal_maal: null, protein_maal: null, allergier: [], ikke_lide: [], kan_lide: [], tid_pr_dag: null, maaltider: null })

const mock = createMockSupabase({ users, tables })
await mock.listen(MOCK_PORT)
const vite = await startVite(), browser = await launchBrowser(), fejl = [], log = []
let ok = true
const noter = t => { log.push(t); console.log(t) }
const tjek = (betingelse, tekst) => { if (!betingelse) { ok = false; noter('FEJL: ' + tekst) } }
const gram = (etiket, vare) => { const m = etiket.match(new RegExp(vare + '[^\\d]*(\\d[\\d.]*)\\s*g')); return m ? Number(m[1].replace(/\./g, '')) : null }

async function aabnIndkoeb(page) {
  await page.getByRole('button', { name: 'Kost', exact: true }).first().click({ timeout: 30000 })
  const knap = page.getByRole('button', { name: /^Indkøb \(\d+ varer?\)$/ })
  await knap.waitFor({ timeout: 20000 })
  await page.waitForTimeout(1000)
  await knap.click()
  const sektion = page.locator('section[aria-label="Indkøb fra kostplanen"]')
  await sektion.getByRole('list', { name: 'Samlet bruttobehov' }).getByRole('checkbox', { name: /^Købt:/ }).first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(600)
  return sektion
}
// Alle linjer i Indkøb, også dem i "I kurven": { navn, etiket, koebt }.
// CSS og ikke getByRole: linjerne i den sammenfoldede "I kurven" er skjult for rollen, men skal tælles med.
const linjer = sektion => sektion.locator('button[role="checkbox"][aria-label^="Købt:"]').evaluateAll(bokse => bokse.map(b => {
  const etiket = b.getAttribute('aria-label').replace(/^Købt: /, '')
  return { navn: etiket.split(/[:,]| \d/)[0].trim(), etiket, koebt: b.getAttribute('aria-checked') === 'true' }
}))
const find = (liste, vare) => liste.find(l => l.navn === vare || l.etiket.startsWith(vare + ' ') || l.etiket.startsWith(vare + ':'))

try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' })
  const page = await ctx.newPage(); page.setDefaultTimeout(15000)
  page.on('pageerror', e => fejl.push(e.message))
  await page.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ } })
  mock.setClock(NU)
  await page.clock.install({ time: new Date(NU) })
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()

  // 1. Indkøb før: hele ugen, Torsk fra onsdag er med.
  let sektion = await aabnIndkoeb(page)
  const dageFoer = await sektion.getByText(/^Valgte dage: /).first().textContent()
  const foer = await linjer(sektion)
  noter('Før, ' + dageFoer + '\n  ' + foer.map(l => l.etiket).join('\n  '))
  tjek(/mandag/.test(dageFoer) && /søndag/.test(dageFoer), 'før: hele ugen er valgt: ' + dageFoer)
  tjek(find(foer, 'Torsk') && !find(foer, 'Kalkunbryst'), 'før: Torsk er med og Kalkunbryst ikke')
  tjek(gram(find(foer, 'Havregryn')?.etiket ?? '', 'Havregryn') === sum(FOER, 'Havregryn'), `før: Havregryn ${sum(FOER, 'Havregryn')} g`)

  // 2. Kryds Torsk og Mælk af.
  for (const vare of ['Torsk', 'Mælk']) {
    await sektion.getByRole('checkbox', { name: new RegExp('^Købt: ' + vare) }).first().click()
    await page.waitForTimeout(300)
  }
  const krydset = await linjer(sektion)
  tjek(find(krydset, 'Torsk')?.koebt && find(krydset, 'Mælk')?.koebt, 'Torsk og Mælk er krydset af')
  await page.screenshot({ path: join(OUT, 'indkoeb-390-foer.png') })

  // 3. Onsdag laves igen og aktiveres (samme rækker som planAdapter.activate skriver).
  const [p, v, g] = raekker(uuid(50), uuid(150), ONSDAG, 'NY', '2026-12-14T11:05:00.000001Z')
  mock.table('kostplan_v1_plans').push(p); mock.table('kostplan_v1_versions').push(v); mock.table('kostplan_v1_approvals').push(g)
  await page.clock.setFixedTime(new Date('2026-12-14T11:10:00Z')).catch(() => {})

  // 4. A åbner appen igen og går til Indkøb.
  await page.reload({ timeout: 90000 })
  sektion = await aabnIndkoeb(page)
  const dageEfter = await sektion.getByText(/^Valgte dage: /).first().textContent()
  const efter = await linjer(sektion)
  noter('Efter onsdag lavet igen, ' + dageEfter + '\n  ' + efter.map(l => `${l.koebt ? '[x]' : '[ ]'} ${l.etiket}`).join('\n  '))
  tjek(/mandag/.test(dageEfter) && /søndag/.test(dageEfter), 'efter: hele ugen er stadig valgt: ' + dageEfter)
  for (const vare of ['Kalkunbryst', 'Spinat']) tjek(find(efter, vare), `efter: ${vare} fra den nye onsdag er med`)
  for (const vare of ['Torsk']) tjek(!find(efter, vare), `efter: ${vare} fra den gamle onsdag er væk`)
  for (const vare of ['Havregryn', 'Kalkunbryst', 'Spinat', 'Broccoli']) {
    const vist = gram(find(efter, vare)?.etiket ?? '', vare)
    tjek(vist === sum(EFTER, vare), `efter: ${vare} viser ${vist} g, den nye uge giver ${sum(EFTER, vare)} g`)
  }
  // Et kryds må kun stå på en vare, der stadig er på listen. Siden 3233 (låst i purchaseMarkers.compact-, controller- og
  // fridaScope-prøverne) starter listen forfra, når en dags plan skifter; så er også Mælk tom. Det er et fund til Marc i 4327.
  tjek(efter.filter(l => l.koebt).every(l => !['Torsk'].includes(l.navn)), 'efter: intet kryds på en vare, der er væk')
  noter('Kryds efter: ' + (efter.filter(l => l.koebt).map(l => l.navn).join(', ') || 'ingen (listen starter forfra, som låst siden 3233)'))
  await sektion.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(OUT, 'indkoeb-390-efter.png') })

  // 5. Familiens fælles liste følger den nye onsdag.
  const faelles = page.getByRole('region', { name: 'Fælles', exact: true })
  await faelles.scrollIntoViewIfNeeded()
  await faelles.getByRole('button', { name: 'Åbn Fælles' }).click()
  await faelles.getByRole('button', { name: 'Lav fælles indkøbsliste' }).click({ timeout: 20000 })
  const liste = page.getByRole('region', { name: 'Fælles indkøbsliste' })
  await liste.waitFor({ timeout: 60000 })
  await page.waitForTimeout(800)
  const tekst = (await liste.innerText()).replace(/\n+/g, ' | ')
  noter('Fælles liste: ' + tekst.slice(0, 900))
  tjek(/Kalkunbryst/.test(tekst) && /Spinat/.test(tekst), 'fælles liste: varerne fra den nye onsdag er med')
  tjek(!/Torsk/.test(tekst), 'fælles liste: Torsk fra den gamle onsdag er væk')
  tjek(new RegExp('Havregryn[^|]*' + sum(EFTER, 'Havregryn')).test(tekst), `fælles liste: Havregryn ${sum(EFTER, 'Havregryn')} g`)
  await liste.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(OUT, 'faelles-390-efter.png') })

  tjek(await page.evaluate(() => document.documentElement.scrollWidth) <= 390, 'ingen vandret rulning')
  tjek(!fejl.length, 'browserfejl: ' + fejl.join(' | '))
  await ctx.close()
} catch (e) { ok = false; noter('FEJL: ' + String(e?.message ?? e).split('\n')[0]) } finally {
  noter(ok ? 'indkoeb-generer-4327: PASS' : 'indkoeb-generer-4327: FAIL')
  writeFileSync(join(OUT, 'indkoeb-generer-4327.txt'), log.join('\n'))
  await browser.close(); await vite.stop(); await mock.close?.()
  process.exitCode = ok ? 0 : 1
}
