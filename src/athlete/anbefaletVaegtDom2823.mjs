// Ordre 2823: lukket prøve-loader til én DOM-prøve, der renderer de rigtige DagensPasCard.jsx og
// ProgramTab.jsx. React er falsk (prog5Dom.mjs), net og lager er stubbet; alt andet er de rigtige filer.
import { registerHooks } from 'node:module'
import { readFileSync } from 'node:fs'
import { jsx } from './prog5Jsx.mjs'

export * from './prog5Dom.mjs'
export const useId = () => 'synthetic-id'
export const createPortal = node => node
export default {}

const dom = new URL('./anbefaletVaegtDom2823.mjs', import.meta.url).href
const prog5Dom = new URL('./prog5Dom.mjs', import.meta.url).href

export function install() {
  return registerHooks({
    resolve(specifier, context, next) {
      if (specifier === 'react' || specifier === 'react-dom') return { url: dom, shortCircuit: true }
      if (/(?:^|\/)supabase(?:\.js)?$/.test(specifier)) return { url: prog5Dom, shortCircuit: true }
      if (specifier === './PasOverblik.jsx') return { url: dom + '#pas-overblik', shortCircuit: true }
      return next(specifier, context)
    },
    load(url, context, next) {
      if (url.endsWith('.jsx') && url.includes('/src/athlete/')) return { format: 'module', shortCircuit: true,
        source: `import { h as __h } from '${prog5Dom}';\n${jsx(readFileSync(new URL(url), 'utf8'))}` }
      // PasOverblik (dialog med DOM-lyttere) er uden betydning for vægten og stubbes.
      if (url.endsWith('#pas-overblik')) return { format: 'module', shortCircuit: true, source: 'export default () => null' }
      if (url.endsWith('.css')) return { format: 'module', shortCircuit: true, source: 'export default {}' }
      return next(url, context)
    },
  })
}
