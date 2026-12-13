// ORDRE 4157: links fra mails (bekræft konto, ny adgangskode) kan være
// udløbet eller allerede brugt. Supabase sender så brugeren tilbage med
// #error=access_denied&error_code=otp_expired&error_description=... (eller
// samme felter i ?-delen). Uden dette landede atleten på loginsiden uden et ord.

export const LINK_UDLOEBET = 'Linket er udløbet eller allerede brugt. Log ind med din mail og adgangskode. Har du glemt koden, så tryk Glemt adgangskode og få et nyt link.'
export const LINK_FEJL = 'Linket kunne ikke bruges. Log ind med din mail og adgangskode, eller tryk Glemt adgangskode og få et nyt link.'

function felter(del) {
  try { return new URLSearchParams(String(del || '').replace(/^[#?]/, '')) } catch { return new URLSearchParams() }
}

// Returnerer en dansk besked, hvis adressen bærer en linkfejl, ellers null.
export function linkFejl(hash = '', search = '') {
  for (const q of [felter(hash), felter(search)]) {
    const kode = (q.get('error_code') || '').toLowerCase()
    const fejl = (q.get('error') || '').toLowerCase()
    const tekst = (q.get('error_description') || '').toLowerCase()
    if (!kode && !fejl && !tekst) continue
    if (kode === 'otp_expired' || /expired|invalid|already/.test(tekst) || fejl === 'access_denied') return LINK_UDLOEBET
    return LINK_FEJL
  }
  return null
}

// Fjerner fejlfelterne fra adressen, så beskeden ikke kommer igen ved genindlæsning.
// Invitationens ?opret=1&mail=... bevares.
export function adresseUdenLinkFejl(pathname = '/', search = '') {
  const q = felter(search)
  for (const k of ['error', 'error_code', 'error_description']) q.delete(k)
  const rest = q.toString()
  return pathname + (rest ? '?' + rest : '')
}

// Når kontoen er oprettet eller atleten er logget ind, er invitationen brugt:
// næste åbning (fx efter Log ud) skal starte på Log ind, ikke på Opret.
export function adresseUdenInvitation(pathname = '/', search = '') {
  const q = felter(search)
  q.delete('opret'); q.delete('mail')
  const rest = q.toString()
  return pathname + (rest ? '?' + rest : '')
}
