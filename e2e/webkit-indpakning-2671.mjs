// ORDRE 2671: tynd indpakning, der koerer de eksisterende Chromium-proever i WebKit uden at roere deres logik.
// Bruges som forindlaesning: node --import ./e2e/webkit-indpakning-2671.mjs e2e/<proeve>.spec.mjs
// launchBrowser() i harness bruger chromium.launch; her bliver det til webkit.launch, og hver kontekst faar udenPush-hjaelperen.
// WebKit kender ikke clipboard-tilladelserne, saa de fjernes (kopier-knappen proeves ikke i WebKit).
import { chromium } from './harness.mjs'
import { webkit, medUdenPush } from './webkit-uden-push.mjs'

// Ordre 2681: naar siden navigerer, afbryder WebKit appens kald undervejs og melder dem som pageerror
// ("... due to access control checks"). Mocken har svaret; Chromium melder intet.
// En saadan fejl droppes kun, hvis hovedrammen navigerer lige foer eller efter (+-500 ms); ellers naar den prøven.
const AFBRUDT = /due to access control checks.?$/
const medAfbrudtFilter = page => {
  let sidstNav = 0
  page.on('framenavigated', f => { if (f === page.mainFrame()) sidstNav = Date.now() })
  const on = page.on.bind(page)
  page.on = (hvad, fn) => hvad !== 'pageerror' ? on(hvad, fn) : on(hvad, e => {
    if (!AFBRUDT.test(e.message)) return fn(e)
    const t = Date.now()
    setTimeout(() => { if (Math.abs(sidstNav - t) > 500) fn(e) }, 500)
  })
  return page
}

chromium.launch = async opts => {
  const browser = await webkit.launch(opts)
  const nyKontekst = browser.newContext.bind(browser)
  browser.newContext = async (o = {}) => {
    const { permissions, ...rest } = o
    const kontekst = await medUdenPush(await nyKontekst(rest))
    const nySide = kontekst.newPage.bind(kontekst)
    kontekst.newPage = async () => medAfbrudtFilter(await nySide())
    return kontekst
  }
  return browser
}
