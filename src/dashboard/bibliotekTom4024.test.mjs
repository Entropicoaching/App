// Ordre 4024: Bibliotek skelner mellem tomt bibliotek, ingen soegetraef og laesefejl. Kun syntetiske data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement as h } from 'react'

const server = await createServer({ appType: 'custom', logLevel: 'silent', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } })
const { default: BibliotekView } = await server.ssrLoadModule('/src/dashboard/BibliotekView.jsx')
test.after(() => server.close())

const noop = () => {}
const render = (exerciseLibrary, librarySearch = '') => renderToStaticMarkup(h(BibliotekView, {
  addingLibraryEx: false, addLibraryExercise: noop, deleteLibraryExercise: noop, editingLibraryEx: null, exerciseLibrary,
  isMobile: false, libraryAddForm: { name: '', category: '' }, libraryEditForm: { name: '', category: '' }, librarySearch,
  setAddingLibraryEx: noop, setEditingLibraryEx: noop, setLibraryAddForm: noop, setLibraryEditForm: noop, setLibrarySearch: noop,
  updateLibraryExercise: noop,
}))
const tomt = 'Biblioteket er tomt. Tilføj din første øvelse med + Tilføj øvelse.'

test('ingen oevelser og tom soegning: biblioteket er tomt', () => {
  const html = render([])
  assert.ok(html.includes(tomt))
  assert.ok(!html.includes('Ingen øvelser matcher søgningen'))
})

test('oevelser findes men ingen matcher: nuvaerende tekst', () => {
  const html = render([{ id: 'a', name: 'Syntetisk squat', category: 'Squat' }], 'zzz')
  assert.ok(html.includes('Ingen øvelser matcher søgningen'))
  assert.ok(!html.includes(tomt))
})

test('laesefejl: kunne ikke hentes, ikke tomt', () => {
  const lib = Object.assign([], { laesefejl: true })
  const html = render(lib)
  assert.ok(html.includes('Øvelsesbiblioteket kunne ikke hentes'))
  assert.ok(!html.includes(tomt))
})
