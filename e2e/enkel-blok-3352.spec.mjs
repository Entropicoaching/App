// ORDRE 3352: Enkel visning viser blokkens navn og "Fra din coach" (blokbeskrivelsen). 390 px, lys og mørk. Mock.
// Egen kørsel: E2E_VITE_PORT=5352 E2E_MOCK_PORT=8352 VITE_SUPABASE_URL=http://127.0.0.1:8352 node e2e/enkel-blok-3352.spec.mjs
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { ATHLETE_USER, ATHLETE_ID, SESSION_ID } from './fixtures.mjs'
import { seed as kostSeed } from './kost-set-paa-main.spec.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT } from './harness.mjs'

const UD = process.env.UD || 'plan3352'
mkdirSync(UD, { recursive: true })
const BESKRIVELSE = 'Syntetisk blokbeskrivelse: tre uger op, så en let uge'
const TEKNISK = /\b(undefined|null|NaN|uuid|block_name|block_description|\[object|Error|TypeError|Failed)\b/i

function seed() {
  const s = kostSeed(); const uge = s.tables.weeks[0]
  uge.block_name = 'Syntetisk opbygning'; uge.block_description = BESKRIVELSE; uge.coach_note = 'Syntetisk ugenote'
  return s
}

async function koer(skema, browser) {
  const mock = createMockSupabase(seed()); await mock.listen(MOCK_PORT)
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: skema === 'moerk' ? 'dark' : 'light' })
  const ud = { skema }
  try {
    await ctx.addInitScript(({ id }) => {
      try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
      localStorage.setItem('entropi2:onboarding:v1', '1'); localStorage.setItem(`entropi2:onboarding:v1:athlete:${encodeURIComponent(id)}`, '1')
      localStorage.setItem(`entropi_enkel_visning:${id}`, '1')
    }, { id: ATHLETE_ID })
    const page = await ctx.newPage(); page.setDefaultTimeout(12000)
    const fejl = []; page.on('pageerror', e => fejl.push(e.message))
    await page.goto(APP_URL, { timeout: 90000 })
    await page.locator('#athlete-auth-email').fill(ATHLETE_USER.email)
    await page.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.locator(`[data-enkel-pas="${SESSION_ID}"]`).waitFor({ state: 'visible', timeout: 25000 })
    const visning = page.locator('[data-enkel-visning]')
    ud.blok = ((await visning.locator('[data-enkel-blok]').innerText()) || '').trim()
    // Ordre 4286: ugenote og beskrivelse står foldet i én linje; ét tryk viser "Fra din coach".
    await visning.locator('[data-enkel-coach-linje]').click()
    ud.fraCoach = ((await visning.locator('[data-enkel-fra-coach]').innerText()) || '').trim()
    ud.bredde = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
    await page.screenshot({ path: join(UD, `blok-${skema}.png`) })
    ud.fejl = fejl
  } finally { await ctx.close(); await mock.close?.() }
  console.log(`SKAERM ${skema}: ${JSON.stringify(ud)}`)
  return ud
}

async function main() {
  const vite = await startVite(); const browser = await launchBrowser()
  const alt = []
  try { for (const skema of ['lys', 'moerk']) alt.push(await koer(skema, browser)) } finally { await browser.close(); await vite.stop() }
  writeFileSync(join(UD, 'maal.json'), JSON.stringify(alt, null, 1))
  for (const s of alt) {
    assert.deepEqual(s.fejl, [], `${s.skema}: sidefejl`)
    assert.equal(s.blok.toLowerCase(), 'syntetisk opbygning')
    assert.match(s.fraCoach, /Fra din coach/i); assert.ok(s.fraCoach.includes(BESKRIVELSE))
    assert.ok(s.bredde[0] <= s.bredde[1], `${s.skema}: vandret scroll`)
    assert.doesNotMatch(s.blok + s.fraCoach, TEKNISK)
  }
  console.log('enkel-blok-3352: PASS')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
