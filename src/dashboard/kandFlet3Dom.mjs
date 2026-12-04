const registerHooks = (...args) => registryHooks(import.meta.url)(...args)
import { existsSync as exactExists } from 'node:fs'
import { registryHooks } from '../testModuleRegistry.mjs'
import { readFileSync, existsSync } from 'node:fs'
import { jsx } from '../coachNoteJsx.mjs'
export function h(type, props, ignored, ...children) {
  children = children.flat(Infinity).filter(x => x != null && x !== false)
  return typeof type === 'function' ? type({ ...props, children }) : { type, props: props || {}, children }
}
export function createElement(type, props, ...children) { return h(type, props, null, ...children) }
export const useState = () => { throw Error('Unexpected useState in OFF tree') }
// Ordre 2924: VideoReviewModal lukker i en effekt efter deling; effekt og ref er inaktive i denne stub, useState kaster stadig.
export const useEffect = () => {}
export const useRef = () => ({ current: null })
export const Fragment = Symbol('Fragment')
export const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.children || []).flatMap(nodes)]
export const text = tree => typeof tree === 'string' || typeof tree === 'number' ? String(tree) : (tree?.children || []).map(text).join(' ')
const self = import.meta.url
const root = new URL('../', self).href
registerHooks({
  resolve(specifier, context, next) {
      if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.startsWith('file:')) {
        for (const ext of ['.js', '.jsx', '.mjs']) if (exactExists(new URL(specifier + ext, context.parentURL))) { specifier += ext; break }
      }
    if (context.parentURL?.startsWith(root)) {
      if (specifier === 'react') return { url: self, shortCircuit: true }
      if (/^(\.\.\/|\.\/)supabase(?:\.js)?$/.test(specifier)) return { url: 'data:text/javascript,export const supabase = new Proxy({}, {get(){throw Error("Unexpected backend access")}}); export const withRetry = f => f()', shortCircuit: true }
      if (specifier === './AnalysePakkeReview.jsx') return { url: 'data:text/javascript,export default function AnalysePakkeReview(){return null}', shortCircuit: true }
      if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) {
        for (const ext of ['.js', '.jsx']) {
          const url = new URL(specifier + ext, context.parentURL)
          if (existsSync(url)) return { url: url.href, shortCircuit: true }
        }
      }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.startsWith(root) && url.endsWith('.jsx')) return { format: 'module', source: `import { h as __h } from ${JSON.stringify(self)};\n` + jsx(readFileSync(new URL(url), 'utf8')), shortCircuit: true }
    return next(url, context)
  },
})
