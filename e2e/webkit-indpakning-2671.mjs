// ORDRE 2671: tynd indpakning, der koerer de eksisterende Chromium-proever i WebKit uden at roere deres logik.
// Bruges som forindlaesning: node --import ./e2e/webkit-indpakning-2671.mjs e2e/<proeve>.spec.mjs
// launchBrowser() i harness bruger chromium.launch; her bliver det til webkit.launch, og hver kontekst faar udenPush-hjaelperen.
// WebKit kender ikke clipboard-tilladelserne, saa de fjernes (kopier-knappen proeves ikke i WebKit).
import { chromium } from './harness.mjs'
import { webkit, medUdenPush } from './webkit-uden-push.mjs'

chromium.launch = async opts => {
  const browser = await webkit.launch(opts)
  const nyKontekst = browser.newContext.bind(browser)
  browser.newContext = async (o = {}) => {
    const { permissions, ...rest } = o
    return medUdenPush(await nyKontekst(rest))
  }
  return browser
}
