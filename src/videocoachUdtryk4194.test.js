// Ordre 4194: videocoachen i Entropis udtryk. Faner med almindelige danske ord i appens skrift,
// ikke versaler og monospace; "Optag eller vælg video" er første handling i begge atletveje;
// tryk-mål mindst 44 px og læsbar skrift ved 390 px. Chromium-kørslen ligger i plan\4194 (probe.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const fil = navn => fileURLToPath(new URL(`../public/${navn}`, import.meta.url))
const html = readFileSync(fil('videocoach.html'), 'utf8').replace(/\r\n/g, '\n')
const cssSti = fil('videocoach-udtryk.css')
const css = existsSync(cssSti) ? readFileSync(cssSti, 'utf8') : ''

test('4194: udtrykket indlæses sidst i head, efter de gamle stilblokke', () => {
  assert.ok(css.length > 0, 'public/videocoach-udtryk.css findes')
  const link = html.indexOf('<link rel="stylesheet" href="videocoach-udtryk.css')
  assert.ok(link > html.lastIndexOf('</style>', html.indexOf('</head>')), 'linket ligger efter sidste <style> i head')
  assert.ok(link < html.indexOf('</head>'))
})

test('4194: fanerne hedder Video, Stangbane og Gem video', () => {
  assert.match(html, /id="vcTabVideo"[^>]*>Video</)
  assert.match(html, /id="vcTabReview"[^>]*>Stangbane</)
  assert.match(html, /id="vcTabExport"[^>]*>Gem video</)
  assert.ok(!html.includes(": path && view === 'review' ? 'Eksport'"), 'næste-knappen siger heller ikke Eksport')
})

test('4194: appens skrift, ingen versaler, ingen monospace på knapper og faner', () => {
  assert.match(css, /--vc-sans:\s*'IBM Plex Sans'/)
  assert.match(css, /text-transform:\s*none\s*!important/)
  assert.match(css, /font-family:\s*var\(--vc-sans\)\s*!important/)
  assert.ok(html.includes('family=IBM+Plex+Sans'), 'IBM Plex Sans hentes som i appen')
})

test('4194: appens varme farver', () => {
  for (const [navn, vaerdi] of [['--bg', '#1e1912'], ['--panel', '#28211a'], ['--accent', '#d99a3d'], ['--text', '#f4ede1']]) {
    assert.ok(css.includes(`${navn}:${vaerdi}`), `${navn} er ${vaerdi}`)
  }
})

test('4194: 44 px tryk-mål og mindst 14 px skrift i fanerne ved 390 px', () => {
  const mobil = css.slice(css.indexOf('@media (max-width:700px)'))
  assert.ok(mobil.length > 30, 'der findes en mobilblok')
  assert.match(mobil, /#vcWorkspaceTabs button[^{]*\{[^}]*min-height:44px[^}]*font-size:15px/)
  assert.match(mobil, /min-height:44px/)
})

test('4194: Optag eller vælg video står før guiden i begge atletveje', () => {
  const start = html.indexOf('if (VC_ATHLETE_INSTANT) {\n    dropHint.innerHTML')
  assert.ok(start > 0)
  const blok = html.slice(start, html.indexOf('renderFilmGuide();', start))
  const knapper = [...blok.matchAll(/athleteOpenVideoBtn" class="athCta" type="button">([^<]+)</g)].map(m => m[1])
  assert.deepEqual(knapper, ['Optag eller vælg video', 'Optag eller vælg video'])
  for (const del of blok.split('} else {')) assert.ok(del.indexOf('athleteOpenVideoBtn') < del.indexOf('athFilmGuide'), 'knappen før guiden')
})

test('4194: hent-linket efter Gem video ligger over atletens resultatpanel', () => {
  const panel = Number((html.match(/body\.athlete #athleteInstantResult \{[^}]*z-index:(\d+)/) || [])[1])
  const link = Number((css.match(/body\.athlete #downloadLink \{[^}]*z-index:(\d+)/) || [])[1])
  assert.ok(panel > 0, 'panelets z-index findes')
  assert.ok(link > panel, `linket (${link}) ligger over panelet (${panel})`)
})

test('4194: hent-linket flyttes ud af footeren hos atleten, så position:fixed gælder skærmen', () => {
  const start = html.indexOf('function saveRec(mime, mic) {')
  const krop = html.slice(start, html.indexOf('\n}\n', start))
  assert.ok(krop.includes('if (ATHLETE && downloadLink.parentElement !== document.body) document.body.appendChild(downloadLink);'))
  assert.ok(krop.indexOf('document.body.appendChild(downloadLink)') < krop.indexOf('downloadLink.hidden = false'))
})
