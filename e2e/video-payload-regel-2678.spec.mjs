// ORDRE 2678 (Marc 30. nov. 21:10, fejlen "vidoe analyses v3 payloads bounds"): coach logger ind, aabner sin egen
// profil i atletvisningen ved 390x844 og sender et tegnet testklip (syntetisk, intet rigtigt materiale).
// Mocken kender nu check-reglen video_analyses_v3_payload_bounds bag flaget videoRegel:
//  - gammel (live i dag): send afvises med 23514; appen viser 2673s danske fejltekst, aldrig reglens navn,
//    og der gemmes ingen raekke.
//  - ny (udkast 20261130_video_payload_bounds_awaiting.sql): raekken gemmes som awaiting_analysis, og coachen kan
//    fuldfoere den med reps (UPDATE til complete). bias_note paa athlete_submission afvises stadig (2676).
// ORDRE 2756: atleten sporer sættet i testen, så sendingen nu bærer analysen med og rækken er complete (også med den gamle regel,
// fordi en fuldført række altid var lovlig). Den afventende række (usporet sæt) bevises i PGlite (videoCoachPayloadBounds2673.sql.test.mjs
// og videoAnalyseMedVideo2756.test.mjs).
// Kørsel: node e2e/video-payload-regel-2678.spec.mjs
// (E2E_VITE_PORT, E2E_MOCK_PORT, VITE_SUPABASE_URL og E2E_LAGER_PORT kan sættes; OUT_2678 vælger mappen.)

import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'
import { buildSeed, COACH_USER, ATHLETE_ID } from './fixtures.mjs'
import { startVite, launchBrowser, APP_URL, MOCK_PORT, OUT_DIR, ensureCoachSporingClip } from './harness.mjs'
import { calibrateAthlete, CLICK_AT_S } from './athlete-film-et-saet.mjs'
import { handleVideolager } from '../src/videolager/worker.js'

const NOTE = 'god dybde i bunden'
const REGEL_NAVN = 'video_analyses_v3_payload_bounds'
const LAGER_PORT = Number(process.env.E2E_LAGER_PORT || 8995)

export function memoryBucket() {
  const store = new Map()
  return {
    store,
    async head(key) { return store.has(key) ? { size: store.get(key).length } : null },
    async put(key, body) { store.set(key, new Uint8Array(await new Response(body).arrayBuffer())) },
    async get(key) { const b = store.get(key); return b ? { size: b.length, body: b, httpMetadata: { contentType: 'video/mp4' } } : null },
  }
}

export function startLager(env) {
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const body = chunks.length ? Buffer.concat(chunks) : undefined
    const request = new Request(`http://127.0.0.1:${LAGER_PORT}${req.url}`, { method: req.method, headers: req.headers,
      body: ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : body })
    const response = await handleVideolager(request, env)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(Buffer.from(await response.arrayBuffer()))
  })
  return new Promise(resolve => server.listen(LAGER_PORT, '127.0.0.1', () => resolve(server)))
}

// Hjem, "Mere i dag", "Film et sæt til videocoach", tegnet klip, start, skive, notat, stangbane, send.
export async function filmAndSend(page, clipPath) {
  await page.getByText('Mere i dag', { exact: true }).click({ timeout: 15000 })
  await page.getByText('Film et sæt til videocoach', { exact: true }).click()
  const frame = page.frameLocator('iframe[title="VideoCoach"]')
  await frame.locator('body.athlete').waitFor({ state: 'attached', timeout: 10000 })
  await frame.locator('#fileInput').setInputFiles(clipPath)
  await frame.locator('body[data-athlete-state="ready"]').waitFor({ state: 'attached', timeout: 15000 })
  await frame.locator('#vcAthleteLift').selectOption({ label: 'Squat' })
  await frame.locator('video').first().evaluate((v, t) => new Promise(resolve => {
    v.addEventListener('seeked', resolve, { once: true }); v.currentTime = t
  }), CLICK_AT_S)
  await frame.locator('#athleteMarkStartBtn').click()
  const canvas = frame.locator('#canvas')
  const box = await canvas.boundingBox()
  await page.waitForTimeout(300)
  assert.ok(await calibrateAthlete(frame, page, canvas, box), 'skiven blev ikke fundet')
  await frame.locator('body[data-athlete-state="done"]').waitFor({ state: 'attached', timeout: 90000 })
  await frame.locator('#athleteInstantResult').waitFor({ state: 'visible', timeout: 5000 })
  await frame.locator('#athleteNoteInput').click()
  await page.keyboard.type(NOTE, { delay: 30 })
  await frame.locator('#athleteInstantSaveBtn').click()
  await frame.locator('body[data-athlete-state="sent"], body[data-athlete-state="failed"]').first()
    .waitFor({ state: 'attached', timeout: 30000 }).catch(() => {})
  return { frame, state: await frame.locator('body').evaluate(b => b.dataset.athleteState),
    status: await frame.locator('#athleteStatus').innerText().catch(() => '') }
}

export async function coachSend(browser, clipPath, out, regel) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  try {
    await page.goto(APP_URL)
    await page.locator('#athlete-auth-email').fill(COACH_USER.email)
    await page.locator('#athlete-auth-password').fill(COACH_USER.password)
    await page.getByRole('button', { name: 'Log ind' }).click()
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 15000 })
    await page.evaluate(id => { localStorage.setItem('entropi_my_athlete_id', id) }, ATHLETE_ID)
    await page.reload()
    await page.getByRole('button', { name: /Åbn programmet for Testatlet/ }).waitFor({ state: 'visible', timeout: 15000 })
    const minKnap = page.getByRole('button', { name: /^(⚡ )?Min træning$/i })
    if (await minKnap.count() > 0) await minKnap.first().click()
    else await page.getByText('Min træning', { exact: true }).first().click()
    await page.getByRole('button', { name: /Til coachportalen|← Coach view/ }).waitFor({ state: 'visible', timeout: 10000 })
    const sent = await filmAndSend(page, clipPath)
    await page.screenshot({ path: join(out, `video-payload-regel-2678-${regel}.png`) })
    // Fejlen vises i VideoCoachens ark (Ikke sendt, Aarsag); #athleteStatus og tilstanden bliver staaende paa done.
    const sideTekst = (await sent.frame.locator('body').innerText()).replace(/\s+/g, ' ')
    return { ...sent, sideTekst, errors }
  } finally { await page.close() }
}

async function main() {
  const out = process.env.OUT_2678 || OUT_DIR
  const { path: clipPath } = ensureCoachSporingClip('glat')
  const mockUrl = `http://127.0.0.1:${MOCK_PORT}`
  const lagerEnv = { VIDEO: memoryBucket(), SUPABASE_URL: mockUrl, SUPABASE_PUBLISHABLE_KEY: 'e2e-offentlig',
    ALLOWED_ORIGINS: APP_URL.replace(/\/$/, '') }
  const lager = await startLager(lagerEnv)
  process.env.VITE_VIDEOLAGER_URL = `http://127.0.0.1:${LAGER_PORT}`
  const vite = await startVite()
  const browser = await launchBrowser()
  console.log(`egne processer: node ${process.pid}, vite ${vite.child.pid}`)
  let mock = null
  try {
    const raekker = async () => (await (await fetch(`${mockUrl}/__e2e/table?name=video_analyses`)).json())
      .filter(r => r.athlete_id === ATHLETE_ID)
    const patch = (id, body) => fetch(`${mockUrl}/rest/v1/video_analyses?id=eq.${id}`, { method: 'PATCH',
      headers: { 'content-type': 'application/json', prefer: 'return=representation' }, body: JSON.stringify(body) })

    // GAMMEL regel: afvist, dansk tekst, ingen raekke.
    mock = createMockSupabase(buildSeed({}), { videoRegel: 'gammel' })
    await mock.listen(MOCK_PORT)
    const gammel = await coachSend(browser, clipPath, out, 'gammel')
    const gammelRaekker = await raekker()
    console.log('gammel', JSON.stringify({ state: gammel.state, status: gammel.status.replace(/\s+/g, ' ').slice(0, 200), raekker: gammelRaekker.length }))
    assert.equal(gammel.state, 'sent', `gammel regel: ikke sendt (${gammel.status})`)
    assert.equal(gammelRaekker.length, 1, 'gammel regel: forventede én raekke')
    assert.equal(gammelRaekker[0].analysis_state, 'complete', 'gammel regel: sporet saet skal gemmes som complete')
    assert.ok(gammelRaekker[0].reps_count >= 1 && gammelRaekker[0].rep_details.length === gammelRaekker[0].reps_count, 'gammel regel: reps og rep_details stemmer ikke')
    assert.deepEqual(gammel.errors, [], 'gammel regel: kastede fejl')
    await mock.close(); mock = null

    // NY regel: gemt som awaiting_analysis, coachen fuldfoerer med reps.
    mock = createMockSupabase(buildSeed({}), { videoRegel: 'ny' })
    await mock.listen(MOCK_PORT)
    const ny = await coachSend(browser, clipPath, out, 'ny')
    const nyRaekker = await raekker()
    console.log('ny', JSON.stringify({ state: ny.state, status: ny.status.replace(/\s+/g, ' ').slice(0, 160), raekker: nyRaekker.length }))
    assert.equal(ny.state, 'sent', `ny regel: ikke sendt (${ny.status})`)
    assert.equal(nyRaekker.length, 1, 'ny regel: forventede én raekke')
    const row = nyRaekker[0]
    assert.equal(row.analysis_state, 'complete')
    assert.ok(row.reps_count >= 1 && row.rep_details.length === row.reps_count, 'ny regel: reps og rep_details stemmer ikke')
    assert.ok(row.bar_path && row.bar_path.dx.length > 0, 'ny regel: stangbanen fulgte ikke med')
    assert.equal(row.session_context?.athlete_note, NOTE)
    assert.equal(lagerEnv.VIDEO.store.has(row.video_path), true, 'klippet ligger ikke i videolageret')
    assert.deepEqual(ny.errors, [], 'ny regel: kastede fejl')
    // bias_note paa athlete_submission afvises stadig (2676), ogsaa paa en fuldfoert raekke.
    const biasFejl = await patch(row.id, { bias_note: 'roterer' })
    assert.equal(biasFejl.status, 400, 'bias_note paa athlete_submission blev ikke afvist')
    assert.equal((await biasFejl.json()).code, '23514')

    console.log('\nGRØN: et sporet saet sendes som complete med reps, rep_details og stangbane under begge regler; bias_note afvises stadig')
    process.exitCode = 0
  } catch (err) {
    console.error('\nFEJL:', err.message)
    process.exitCode = 1
  } finally {
    await browser.close().catch(() => {})
    await vite.stop().catch(() => {})
    if (mock) await mock.close().catch(() => {})
    await new Promise(r => { lager.closeAllConnections?.(); lager.close(r) })
  }
}

if (process.argv[1] && process.argv[1].endsWith('video-payload-regel-2678.spec.mjs')) main()
