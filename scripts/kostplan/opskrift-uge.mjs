#!/usr/bin/env node
// Ordre 3940: node scripts/kostplan/opskrift-uge.mjs <uge-ind.json> --praef <praeferencer.json> --ud <ugeplan.json> [--fri <0 til 30>] [--indkoeb <indkoeb.txt>]
// Bygger kostugen af rigtige opskrifter (husstandsopskrifterne og kostugens ekstra) ud fra
// personens præferencer: allergier er et hårdt filter, "kan ikke lide" fjerner retter,
// "kan lide" vælges først, og tid pr. dag, budget pr. uge og antal måltider overholdes.
// Hver portion skaleres med husstandsplanens egen portion() til personens kcal og protein,
// og ugen kører de samme prøver som lav-uge (realisme, kontrakt, 5 %-grænsen).
// Hvert måltid bærer opskrift_id; skriv-forslag.mjs gemmer det i calculation_basis.opskrift_ids,
// fordi databasens kostplan_v1_valid_meals kun tillader name og portions på et måltid.
// Indkøbslisten bygges med husstandens bygIndkoeb (kogt/rå omregning og pakninger).
// Ingen database, nøgler eller net. Ingen navne: personen kendes kun som uuid.
// uge-ind.json: { athleteId, goal, intensity, rationale, basisAsOf, targets: { kcal, protein, as_of },
//   carb, fat, start: 'ÅÅÅÅ-MM-DD', kropsvaegt? }  (samme felter som lav-uge, uden dagtyper)
// Ordre 4394: --aftensmad-fra <ugeplan.json> giver samme aftensmad som den koblede atlets uge, med egne gram.
// Ordre 4191: kernen ligger i src/entropi2/kostplan/opskriftUge.mjs (browser-sikker); her er kun CLI-laget.
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { opskriftUge, samletIndkoeb, aftensmadFra, ForslagFejl, friProcent } from '../../src/entropi2/kostplan/opskriftUge.mjs'
export * from '../../src/entropi2/kostplan/opskriftUge.mjs'

const stop = message => { throw new ForslagFejl(message) }

async function main(argv) {
  const flag = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined }
  if (argv[0] === 'samlet') {
    const i = argv.indexOf('--indkoeb')
    const rest = argv.slice(1).filter((_, n) => i < 0 || (n + 1 !== i && n + 1 !== i + 1))
    if (rest.length < 2 || rest.length % 2) stop('Brug: node opskrift-uge.mjs samlet <ugeplan-1.json> <fri-1> <ugeplan-2.json> <fri-2> [--indkoeb <samlet.txt>]')
    const personer = []
    for (let n = 0; n < rest.length; n += 2) personer.push({ ugeplan: JSON.parse(readFileSync(rest[n], 'utf8')), fri: rest[n + 1] })
    const { tekst } = samletIndkoeb(personer)
    if (flag('--indkoeb')) writeFileSync(flag('--indkoeb'), tekst + '\n')
    process.stdout.write(tekst + '\n')
    return
  }
  const values = new Set(['--ud', '--praef', '--fri', '--indkoeb', '--aftensmad-fra'].map(n => argv.indexOf(n) + 1).filter(i => i > 0))
  const file = argv.find((arg, i) => !arg.startsWith('--') && !values.has(i))
  const ud = flag('--ud'), praefFil = flag('--praef')
  if (!file || !ud || !praefFil) stop('Brug: node opskrift-uge.mjs <uge-ind.json> --praef <praeferencer.json> --ud <ugeplan.json> [--fri <0 til 30>] [--indkoeb <indkoeb.txt>] [--aftensmad-fra <koblet-ugeplan.json>]')
  const fri = argv.includes('--fri') ? friProcent(flag('--fri')) : 0
  const read = path => JSON.parse(readFileSync(path, 'utf8'))
  const aftensmad = flag('--aftensmad-fra') ? aftensmadFra(read(flag('--aftensmad-fra'))) : null
  const { ugeplan, tekst, indkoebTekst } = opskriftUge(read(file), read(praefFil), { fri, aftensmad })
  writeFileSync(ud, JSON.stringify(ugeplan, null, 1))
  if (flag('--indkoeb')) writeFileSync(flag('--indkoeb'), indkoebTekst + '\n')
  process.stdout.write(tekst + '\n\n' + indkoebTekst + '\n')
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(`Stop: ${error.message}\n`)
    process.exitCode = 1
  })
}
