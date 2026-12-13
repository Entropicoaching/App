// Offline-genindlaesning paa produktionsbyg. Kørsel: node plan/4090/offline-proeve.mjs <port> <foer|efter>
import { chromium } from '../../e2e/harness.mjs'
import { mkdirSync } from 'node:fs'
const port = process.argv[2] || '4190', tag = process.argv[3] || 'foer'
const url = `http://localhost:${port}/`
mkdirSync('plan/4090', { recursive: true })
const browser = await chromium.launch({ headless: true })
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } })
const page = await ctx.newPage()
await page.goto(url, { waitUntil: 'load' })
await page.evaluate(async () => { await navigator.serviceWorker.ready })
await page.waitForTimeout(2500)
await page.screenshot({ path: `plan/4090/${tag}-online.png` })
await ctx.setOffline(true)
let res = 'ok'
try { await page.reload({ waitUntil: 'load', timeout: 15000 }) } catch (e) { res = 'FEJL ' + e.message.split('\n')[0] }
await page.waitForTimeout(2000)
const tekst = (await page.evaluate(() => document.body.innerText)).trim().length
const harRod = await page.evaluate(() => !!document.querySelector('#root')?.children.length)
await page.screenshot({ path: `plan/4090/${tag}-offline.png` })
console.log(JSON.stringify({ res, tekst, harRod }))
await browser.close()
