// Klient-opdatering: sikrer at nye deploys faktisk når atleternes enheder,
// særligt iOS-hjemmeskærms-PWA'er der ellers kan køre en forældet app-bundle.
// Sammen med service-workerens network-first-navigation (public/sw.js) giver
// det en pålidelig opdateringssti uden serverstyrede cache-headers.

import { hasPendingGuardedWrite } from './athleteWriteGuard.js'

const CURRENT_BUILD_ID = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : null
const RELOAD_GUARD_KEY = 'entropi_update_reloaded_for'

// ORDRE 167 · commit 2 — ren, enhedstestet (appUpdate.test.js) afgørelse af
// om et controllerchange-event skal udløse et genload. self.clients.claim()
// i public/sw.js's activate-håndtering får controllerchange til at fyre på
// ENHVER klient der lige har registreret workeren for FØRSTE gang, ikke kun
// når en ægte opdatering afløser en tidligere aktiv worker. hadController
// (navigator.serviceWorker.controller FØR dette script kørte) skelner de to:
// kun sat hvis en worker ALLEREDE kontrollerede siden, dvs. en ægte afløsning.
export function shouldReloadOnControllerChange(hadController, alreadyRefreshing) {
  return hadController && !alreadyRefreshing
}

// Generalprøven (ordre 80): reg.update() afviser med InvalidStateError, mens en worker installeres.
// Afvisningen blev ikke fanget og gav en browserfejl ved hver opdatering. Nu fanges den.
export async function nudgeServiceWorker(container) {
  try {
    const reg = await container?.getRegistration()
    await reg?.update()
  } catch { /* sw endnu ikke klar, ignorér */ }
}

// ORDRE 3206 (F21): en ny build-id genindlæste straks, også midt i atletens
// besked, måltid, vægt eller parathed. Nu udsættes genindlæsningen, så længe en
// vagtet skrivning er i gang (athleteWriteGuard.js) eller et fokuseret tekstfelt
// har ugemt indhold. Den sker, når begge er frie, eller når siden skjules.
// Skrivningen har højst én udsættelse (DEFER_MAX_MS); vagtens egen timeout gør,
// at den aldrig hænger. Et felt med tekst venter til tomt, sendt eller skjult.
export const DEFER_MAX_MS = 30000
const RECHECK_MS = 1000

// Ét generelt tjek: det fokuserede felt (besked, note, vægt) har tekst, der ikke er sendt.
export function hasUnsavedFocusedField(doc) {
  const el = doc?.activeElement
  return !!el && !el.readOnly && !el.disabled && /^(TEXTAREA|INPUT)$/.test(el.tagName)
    && !/^(checkbox|radio|range|button|submit|reset|hidden|file|color)$/.test(el.type)
    && String(el.value ?? '').trim() !== ''
}

// Ren og testbar med falske timere: request() ved ny build, pageHidden() ved skjul.
// Tjekket hvert sekund fanger både frigivet skrivning og tømt eller sendt felt.
export function createReloadGate({ reload, isWritePending, hasUnsavedField, timers = globalThis, maxDeferMs = DEFER_MAX_MS }) {
  let requested = false, done = false, deadlinePassed = false, deadline, ticker
  const fire = () => {
    if (done) return
    done = true
    timers.clearTimeout(deadline)
    timers.clearInterval(ticker)
    reload()
  }
  const check = () => { if ((deadlinePassed || !isWritePending()) && !hasUnsavedField()) fire() }
  return {
    request() {
      if (requested) return
      requested = true
      check()
      if (done) return
      deadline = timers.setTimeout(() => { deadlinePassed = true; check() }, maxDeferMs)
      ticker = timers.setInterval(check, RECHECK_MS)
    },
    // Atleten har forladt skærmen, så genindlæs nu.
    pageHidden() { if (requested) fire() },
  }
}

let reloadGate
function requestReload() {
  reloadGate ||= createReloadGate({
    reload: () => location.reload(),
    isWritePending: hasPendingGuardedWrite,
    hasUnsavedField: () => hasUnsavedFocusedField(document),
  })
  reloadGate.request()
}

function onVisibilityChange() {
  if (document.visibilityState === 'hidden') reloadGate?.pageHidden()
  else checkForUpdate()
}

async function checkForUpdate() {
  if (!CURRENT_BUILD_ID || document.visibilityState !== 'visible') return
  // Skub også service-workeren til at tjekke efter en ny version af sig selv.
  nudgeServiceWorker(navigator.serviceWorker)
  let latest
  try {
    const res = await fetch(`/version.json?ts=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return
    latest = (await res.json()).buildId
  } catch { return /* offline eller ingen version.json (fx dev) */ }
  if (!latest || latest === CURRENT_BUILD_ID) return
  // Loop-værn: reload kun én gang pr. ny build, så en stædig cache ikke
  // udløser uendelige genindlæsninger.
  if (sessionStorage.getItem(RELOAD_GUARD_KEY) === latest) return
  sessionStorage.setItem(RELOAD_GUARD_KEY, latest)
  requestReload()
}

export function setupAppUpdate() {
  if (!CURRENT_BUILD_ID) return
  // Når en ny service worker tager kontrol (efter en ægte deploy-afløsning),
  // genindlæs så den nye app-shell/bundle faktisk bruges — se
  // shouldReloadOnControllerChange ovenfor for hvorfor en vagt er nødvendig.
  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller
    let refreshing = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!shouldReloadOnControllerChange(hadController, refreshing)) return
      refreshing = true
      requestReload()
    })
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('focus', checkForUpdate)
  window.addEventListener('online', checkForUpdate)
  checkForUpdate()
}
