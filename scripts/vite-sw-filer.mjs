// ORDRE 4200: uden net var Program og Kost hvide ved koldstart, fordi fanernes chunks (import()) aldrig var hentet
// og derfor ikke lå i service workerens cache. Her skrives byggets hashede JS- og CSS-filer ind i dist/sw.js, så
// service workeren gemmer dem alle ved install (se FILER_I_BYGGET i public/sw.js). Listen og byggets id gør sw.js ny
// ved hver udgave; browseren henter derfor den nye service worker, som gemmer de nye filer og rydder de gamle.
// I vite dev og i node-prøverne røres sw.js ikke (listen er tom, adfærd som før).
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

export const PLADSHOLDER = 'const FILER_I_BYGGET = [] // erstattes ved bygning (scripts/vite-sw-filer.mjs)'

export function byggetsFiler(bundle) {
  return Object.values(bundle)
    .map((f) => f.fileName)
    .filter((navn) => /^assets\/[^/]+\.(js|css)$/.test(navn))
    .sort()
    .map((navn) => `/${navn}`)
}

export function indsaetFiler(swKilde, filer, buildId) {
  if (!swKilde.includes(PLADSHOLDER)) throw new Error('vite-sw-filer: pladsholderen FILER_I_BYGGET mangler i sw.js')
  return swKilde.replace(PLADSHOLDER, `const FILER_I_BYGGET = ${JSON.stringify(filer)} // bygget ${buildId}`)
}

export function swFilerPlugin(buildId) {
  return {
    name: 'entropi-sw-filer',
    apply: 'build',
    writeBundle: {
      order: 'post',
      handler(options, bundle) {
        const sti = join(options.dir || 'dist', 'sw.js')
        if (!existsSync(sti)) return
        writeFileSync(sti, indsaetFiler(readFileSync(sti, 'utf8'), byggetsFiler(bundle), buildId))
      },
    },
  }
}
