#!/usr/bin/env node
// Ordre 3940: personens kostpræferencer, gemt lokalt hos Marc og genbrugt næste uge.
//   node praeferencer.mjs vis <uuid>              skriver filen eller "ingen"
//   node praeferencer.mjs gem <uuid> <svar.json>  tjekker svarene og gemmer dem
//   [--mappe <mappe>] ellers %LOCALAPPDATA%\entropi-kost\praeferencer (uden for repo og bibliotek,
//   og den overlever, når skillen uploades igen). Filnavnet er kun atletens uuid, aldrig et navn.
// svar.json: { kanLide: [], kanIkkeLide: [], allergier: [], allergiOrd: [], budgetUge, tidPrDag, maaltider }
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { tjekPraeferencer } from './opskrift-uge.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const standardMappe = () => join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'entropi-kost', 'praeferencer')

export function filFor(uuid, mappe = standardMappe()) {
  if (!UUID.test(String(uuid))) throw new Error('Brug atletens uuid, aldrig et navn.')
  return join(mappe, `${uuid}.json`)
}

export function vis(uuid, mappe) {
  const fil = filFor(uuid, mappe)
  return existsSync(fil) ? JSON.parse(readFileSync(fil, 'utf8')) : null
}

export function gem(uuid, svar, mappe = standardMappe(), idag = new Date().toISOString().slice(0, 10)) {
  const fil = filFor(uuid, mappe)
  const { opdateret, ...rest } = svar ?? {}
  const tjekket = tjekPraeferencer({ ...rest, opdateret: idag })
  const ud = { ...rest, allergier: tjekket.allergier, opdateret: idag }
  mkdirSync(mappe, { recursive: true })
  writeFileSync(fil, JSON.stringify(ud, null, 1) + '\n')
  return { fil, praef: ud }
}

function main(argv) {
  const i = argv.indexOf('--mappe')
  const mappe = i >= 0 ? argv[i + 1] : standardMappe()
  const [cmd, uuid, svarFil] = argv.filter((a, n) => n !== i && n !== i + 1)
  if (cmd === 'vis') {
    const p = vis(uuid, mappe)
    process.stdout.write(p ? `Præferencer (opdateret ${p.opdateret}), ${filFor(uuid, mappe)}:\n${JSON.stringify(p, null, 1)}\n`
      : `Ingen præferencer for ${uuid}. Spørg Marc de seks spørgsmål før første uge.\n`)
    return
  }
  if (cmd === 'gem' && svarFil) {
    const { fil } = gem(uuid, JSON.parse(readFileSync(svarFil, 'utf8')), mappe)
    process.stdout.write(`Gemt: ${fil}\n`)
    return
  }
  throw new Error('Brug: node praeferencer.mjs vis <uuid> | gem <uuid> <svar.json> [--mappe <mappe>]')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try { main(process.argv.slice(2)) } catch (error) {
    process.stderr.write(`Stop: ${error.message}\n`)
    process.exitCode = 1
  }
}
