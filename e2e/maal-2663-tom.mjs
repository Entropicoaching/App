import { createRequire } from 'node:module'; import { homedir } from 'node:os'; import { join } from 'node:path'; import http from 'node:http'
const pw = createRequire(import.meta.url)(join(homedir(), '.cache','codex-runtimes','codex-primary-runtime','dependencies','node','node_modules','playwright'))
const variant = process.argv[2]
const html = `<!doctype html><body>tom side<script>
const v='${variant}';
(async () => {
  if (v==='reg' || v==='regready' || v==='regpm') await navigator.serviceWorker.register('/sw.js')
  if (v==='ready' || v==='regready' || v==='regpm') { await Promise.race([navigator.serviceWorker.ready, new Promise(r=>setTimeout(r,4000))]); console.log('MARK ready ok') }
  if (v==='pm' || v==='regpm') { const r = await navigator.serviceWorker.ready; console.log('MARK pm', typeof r.pushManager); const sub = await r.pushManager.getSubscription(); console.log('MARK sub', sub) }
  console.log('MARK done')
})()
</script>`
const srv = http.createServer((q, r) => { if (q.url === '/sw.js') { r.setHeader('content-type', 'text/javascript'); r.end('self.addEventListener("fetch",()=>{})') } else { r.setHeader('content-type', 'text/html'); r.end(html) } })
await new Promise(r => srv.listen(8964, '127.0.0.1', r))
const b = await pw.webkit.launch({ headless: true }); const c = await b.newContext({ viewport: { width: 390, height: 844 } })
const p = await c.newPage(); let crashed = false; const t0 = Date.now()
p.on('crash', () => { crashed = true; console.log('CRASH efter', Date.now() - t0) }); p.on('console', m => console.log(Date.now() - t0, m.text()))
await p.goto('http://127.0.0.1:8964/')
let hang = false
try { await Promise.race([p.evaluate(() => 1), new Promise((_, r) => setTimeout(() => r(new Error('hang')), 8000))]) } catch { hang = true }
await p.waitForTimeout(2500)
try { await Promise.race([p.evaluate(() => 1), new Promise((_, r) => setTimeout(() => r(new Error('hang')), 5000))]) } catch { hang = true }
console.log('variant', variant, 'hang=', hang, 'crashed=', crashed)
await b.close().catch(() => {}); srv.close(); process.exit(0)
