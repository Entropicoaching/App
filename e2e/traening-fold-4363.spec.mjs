// ORDRE 4363 (Marc 15. dec.: "for meget i toppen så man skal scrolle ned for at trykke godkendt ... klikke en helt
// øvelse af på en gang"): måler efter samlegrenens nye kort på Hjem. 390 x 844 som atlet, åbn dagens pas fra Hjem:
// første øvelses Godkend og "Alle sæt klaret" står inden for 844 uden scroll; det samme ved øvelse 3, når 1 og 2 er klaret.
// Mock og syntetiske data. Kør: E2E_VITE_PORT=5363 E2E_MOCK_PORT=8963 VITE_SUPABASE_URL=http://127.0.0.1:8963 node e2e/traening-fold-4363.spec.mjs [foer|efter]
import { join } from 'node:path'
import { ATHLETE_USER, SESSION_ID, buildSeed } from './fixtures.mjs'

const mode = process.argv[2] === 'foer' ? 'foer' : 'efter'
const { createMockSupabase } = await import('./mock-supabase.mjs')
const { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR } = await import('./harness.mjs')
const OPVARMNING = [['Cat-cow', 1, '10'], ['Goblet squat', 2, '8'], ['Glute bridge', 2, '12']]
const BAENK = 'e4363000-0000-4000-8000-000000000010', ROE = 'e4363000-0000-4000-8000-000000000020'
const vite = await startVite(); const browser = await launchBrowser()
let fejl = 0
const kraev = (ok, tekst) => { console.log(ok ? 'OK  ' : 'FEJL', tekst); if (!ok) fejl++ }
const maal = {}

function seed() {
  const s = buildSeed(); s.tables.exercise_logs = []
  const squat = s.tables.exercises[0]
  s.tables.exercises = [
    ...OPVARMNING.map(([name, sets, reps], i) => ({ id: `e4363000-0000-4000-8000-00000000000${i + 1}`, session_id: SESSION_ID,
      name: `Opvarmning: ${name}`, sets, reps, intensity: null, note: null, exercise_order: i + 1, recommended_weight: null })),
    { ...squat, exercise_order: 4, note: 'Hold brystet oppe i bunden, og pres knæene ud over tæerne.' },
    { id: BAENK, session_id: SESSION_ID, name: 'Bænkpres', sets: 3, reps: '5', intensity: 'RPE 7', note: 'Pause på brystet.', exercise_order: 5, recommended_weight: 60 },
    { id: ROE, session_id: SESSION_ID, name: 'Stangroning', sets: 3, reps: '8', intensity: 'RPE 7', note: 'Rolig ned, stram ryg.', exercise_order: 6, recommended_weight: 50 },
  ]
  return s
}

async function logInd(page) {
  await page.goto(APP_URL, { timeout: 90000 })
  await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
  await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
  await page.getByRole('button', { name: 'Log ind' }).click()
}

// Står Godkend og "Alle sæt klaret" i skærmen (boundingBox inden for 844), uden at passet er rullet, og rammer et tryk dem?
async function maalKnapper(page, navn) {
  const dialog = page.locator('dialog[aria-label="Dagens pas"]')
  await dialog.evaluate(d => { d.scrollTop = 0 })
  await page.waitForTimeout(300)
  const godkend = page.locator('form[aria-label="Registrer sæt"] button.approve')
  const alle = page.locator('[data-alle-saet-klaret]').first()
  const vh = await page.evaluate(() => window.innerHeight)
  const kasse = async loc => (await loc.count()) ? await loc.boundingBox() : null
  const rammes = loc => loc.evaluate(b => {
    const r = b.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return hit === b || b.contains(hit)
  }).catch(() => false)
  const g = await kasse(godkend), a = await kasse(alle)
  const inde = b => !!b && b.height > 0 && b.y >= 0 && b.y + b.height <= vh
  const res = {
    godkend: g && { y: Math.round(g.y), bund: Math.round(g.y + g.height) }, godkendSynlig: inde(g) && await rammes(godkend),
    alle: a && { y: Math.round(a.y), bund: Math.round(a.y + a.height) }, alleSynlig: inde(a) && await rammes(alle), vh,
  }
  res.over = await page.evaluate(() => {
    const body = document.querySelector('dialog[aria-label="Dagens pas"] .frame > div:not(.handle)')
    const form = document.querySelector('form[aria-label="Registrer sæt"]')
    const out = []
    for (const n of body?.children || []) { if (n === form) break; const r = n.getBoundingClientRect(); if (r.height > 0) out.push(`${n.tagName.toLowerCase()}${n.getAttribute('aria-label') ? `[${n.getAttribute('aria-label')}]` : ''} ${Math.round(r.height)} px: ${(n.textContent || '').trim().slice(0, 50)}`) }
    return out
  })
  await page.screenshot({ path: join(OUT_DIR, `4363-${mode}-${navn}.png`), fullPage: false })
  maal[navn] = res
  console.log(`MAAL ${navn}: ${JSON.stringify(res)}`)
  return res
}

async function klarHeleOevelsen(page, mock, id, naesteTekst) {
  await page.locator('[data-alle-saet-klaret]').first().tap()
  await page.locator('[data-alle-saet-besked]').first().waitFor({ state: 'visible', timeout: 5000 })
  await page.getByText(naesteTekst, { exact: true }).waitFor({ state: 'visible', timeout: 25000 })
  let n = 0
  for (let i = 0; i < 40 && n < 3; i++) { n = mock.table('exercise_logs').filter(r => r.exercise_id === id).length; if (n < 3) await page.waitForTimeout(500) }
  return n
}

try {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  await ctx.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
  const page = await ctx.newPage()
  const sidefejl = []; page.on('pageerror', e => sidefejl.push(e.message))
  try {
    await logInd(page)
    await page.getByRole('button', { name: /Start dagens pas|Åbn dagens pas/ }).first().click({ timeout: 25000 })
    await page.getByText('Sæt 1 af 4', { exact: true }).waitFor({ state: 'visible', timeout: 20000 })
    const o1 = await maalKnapper(page, 'oevelse1')
    kraev(o1.godkendSynlig, `øvelse 1: Godkend står inden for 844 uden scroll (${JSON.stringify(o1.godkend)})`)
    kraev(o1.alleSynlig, `øvelse 1: "Alle sæt klaret" står inden for 844 uden scroll (${JSON.stringify(o1.alle)})`)
    // Øvelse 1 (squat, 4 sæt) og 2 (bænkpres, 3 sæt) klares med ét tryk hver.
    await page.locator('[data-alle-saet-klaret]').first().tap()
    await page.locator('[data-alle-saet-besked]').first().waitFor({ state: 'visible', timeout: 5000 })
    await page.getByText('Sæt 1 af 3', { exact: true }).waitFor({ state: 'visible', timeout: 25000 })
    await page.locator('dialog[aria-label="Dagens pas"] h1').filter({ hasText: /Bænkpres/ }).waitFor({ state: 'visible', timeout: 5000 })
    const nBaenk = await klarHeleOevelsen(page, mock, BAENK, 'Sæt 1 af 3')
    kraev(nBaenk === 3, `øvelse 2: bænkpres har 3 rækker (${nBaenk})`)
    await page.locator('dialog[aria-label="Dagens pas"] h1').filter({ hasText: /Stangroning/ }).waitFor({ state: 'visible', timeout: 15000 })
    const o3 = await maalKnapper(page, 'oevelse3')
    kraev(o3.godkendSynlig, `øvelse 3: Godkend står inden for 844 uden scroll (${JSON.stringify(o3.godkend)})`)
    kraev(o3.alleSynlig, `øvelse 3: "Alle sæt klaret" står inden for 844 uden scroll (${JSON.stringify(o3.alle)})`)
    kraev(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'ingen sidelæns rulning')
    kraev(sidefejl.length === 0, `ingen sidefejl ${sidefejl.join(' | ')}`)
  } finally { await ctx.close(); await mock.close().catch(() => {}) }
} finally { await browser.close().catch(() => {}); await vite.stop?.() }
console.log('MAAL-JSON', JSON.stringify(maal))
if (fejl) { console.error(`FEJL: ${fejl}`); process.exit(1) }
console.log(`OK: godkend og hele øvelsen uden scroll 4363 (${mode})`)
