// ORDRE 4157: syntetisk inviteret atlet til adgangsvejen (ingen rigtige navne eller data).
// e2e/fixtures.mjs ejes af ordre 4156 og røres ikke; seed bygges ovenpå buildSeed().
import { buildSeed, COACH_USER } from './fixtures.mjs'

export { COACH_USER }
export const INVITERET = {
  navn: 'Testklient Adgang',
  email: 'inviteret-4157@e2e.test',
  forkertEmail: 'inviteret-4157-tastefejl@e2e.test',
  password: 'e2e-pass-inviteret-4157',
}
// Supabases svar, når et link fra en mail er udløbet eller allerede brugt.
export const UDLOEBET_HASH = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'

export function buildAdgangSeed() {
  return buildSeed()
}
