// ORDRE 2668: Playwright-WebKit på Windows fryser ved serviceWorker.ready.pushManager.getSubscription() (2663: ikke appens fejl).
// Hjælperen gør getSubscription til en løst null, kun i WebKit. Samme greb som e2e/u8-push.spec.mjs. Intet i src.
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'

const runtimeModules = join(homedir(), '.cache', 'codex-runtimes', 'codex-primary-runtime', 'dependencies', 'node', 'node_modules')
export const { webkit } = createRequire(import.meta.url)(join(runtimeModules, 'playwright'))

export const udenPush = () => {
  try { Object.defineProperty(Notification, 'permission', { get: () => 'default' }) } catch { /* ignoreret */ }
  const erWebKit = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent)
  if (erWebKit && typeof PushManager !== 'undefined') PushManager.prototype.getSubscription = async () => null
}

// Kald på en browser-kontekst, før siderne åbnes.
export const medUdenPush = async context => { await context.addInitScript(udenPush); return context }
