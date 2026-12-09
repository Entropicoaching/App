// Ordre 3380a: som appRev2Fakes, men supabase går til den PostgREST-klient, prøven sætter (PGlite med pakkens filer).
export * from './appRev2Fakes.mjs'
export const supabase = { from: table => globalThis.uge50Klient3380a.from(table) }
