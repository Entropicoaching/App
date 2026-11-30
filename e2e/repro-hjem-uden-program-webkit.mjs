import { createRequire } from 'node:module'; import { homedir } from 'node:os'; import { join } from 'node:path'
import { createMockSupabase } from './mock-supabase.mjs'; import { ATHLETE_USER, buildSeed } from './fixtures.mjs'
import { startVite, APP_URL, MOCK_PORT } from './harness.mjs'
const { webkit } = createRequire(import.meta.url)(join(homedir(), '.cache','codex-runtimes','codex-primary-runtime','dependencies','node','node_modules','playwright'))
const modus = process.argv[2]
const s = buildSeed({ withLogs: true })
if (modus === 'tom') { s.tables.weeks = []; s.tables.sessions = []; s.tables.exercises = []; s.tables.exercise_logs = [] }
if (modus === 'ugeuden') { s.tables.sessions = []; s.tables.exercises = []; s.tables.exercise_logs = [] }
if (modus === 'tomren') { s.tables.weeks = []; s.tables.sessions = []; s.tables.exercises = []; s.tables.exercise_logs = []; for (const k of Object.keys(s.tables)) if (/log|readiness|message|video/.test(k)) s.tables[k] = [] }
if (modus === 'tomsvar') { s.tables.weeks = []; s.tables.sessions = []; s.tables.exercises = []; s.tables.exercise_logs = []; s.tables.readiness_logs = [] }
const mock = createMockSupabase(s); await mock.listen(MOCK_PORT)
const vite = await startVite(); const b = await webkit.launch({ headless: true })
const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: false, reducedMotion: process.argv[3] === 'rm' ? 'reduce' : 'no-preference' })
await c.addInitScript(() => { try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch {} })
const CSS = { nofx: '*{animation:none!important;transition:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important;box-shadow:none!important;text-shadow:none!important}', nogr: '*{background-image:none!important;mask:none!important;-webkit-mask:none!important;clip-path:none!important}', nosticky: '*{position:static!important}', nooverflow: '*{overflow:visible!important;scroll-snap-type:none!important}' }[process.argv[3]]
if (CSS) await c.addInitScript(css => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st) }) }, CSS)
const RM = process.argv[4]
if (RM) await c.addInitScript(sel => { new MutationObserver(() => document.querySelectorAll(sel).forEach(e => e.remove())).observe(document, { childList: true, subtree: true }) }, RM)
const p = await c.newPage(); p.on('crash', () => console.log('CRASH')); p.on('request', r => { const u = r.url(); if (u.includes('/rest/') || u.includes('/auth/') || u.includes('/functions/') || u.includes('/rpc/')) console.log('REQ', r.method(), u.replace('http://127.0.0.1:8957','').slice(0,110)) });
await p.goto(APP_URL); await p.locator('#athlete-auth-email').fill(ATHLETE_USER.email); await p.locator('#athlete-auth-password').fill(ATHLETE_USER.password)
await p.getByRole('button', { name: 'Log ind' }).click(); for (let i=0;i<150;i++){ await p.waitForTimeout(40); try { console.log(i, await p.evaluate(() => document.body.innerHTML.length + ' ' + document.body.innerText.slice(0,900).split(String.fromCharCode(10)).join('|'))) } catch(e){ console.log(i,'DOEDE'); break } }
await p.getByRole('button', { name: /Start dagens pas/ }).first().waitFor({ state: 'visible', timeout: 25000 }).catch(e => console.log('INTET HJEM', e.message.slice(0,900)))
try { console.log((await p.evaluate(() => document.body.innerText)).slice(0, 300)) } catch (e) { console.log('LAESFEJL', e.message.slice(0,80)) }
await b.close().catch(()=>{}); process.exit(0)
