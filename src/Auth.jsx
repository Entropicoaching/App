import { useState } from 'react'
import { supabase } from './supabase'
import { athleteAuthErrorMessage, normalizeAthleteLoginEmail, NO_CONNECTION_MESSAGE } from './athleteOnboarding'
import { linkFejl, adresseUdenLinkFejl, adresseUdenInvitation } from './adgangLink.mjs'

// Ordre 2752: invitationens link (?opret=1&mail=...) åbner Opret med mailen udfyldt. Læses kun ved start.
function startFraLink() {
  try {
    const q = new URLSearchParams(window.location.search)
    if (q.get('opret') !== '1') return { mode: 'login', email: '' }
    return { mode: 'signup', email: normalizeAthleteLoginEmail(q.get('mail') || '') }
  } catch {
    return { mode: 'login', email: '' }
  }
}

// Ordre 4157: et udløbet eller brugt link fra en mail giver en forståelig besked
// på Log ind, og fejlfelterne fjernes fra adressen. Adressen læses, når modulet
// indlæses, før auth-js når at rydde hash'en, og beskeden vises kun én gang.
let linkFejlFraAdresse = (() => {
  try { return typeof window === 'undefined' ? null : linkFejl(window.location.hash, window.location.search) } catch { return null }
})()
function linkFejlVedStart() {
  const besked = linkFejlFraAdresse
  linkFejlFraAdresse = null
  try {
    if (besked) window.history.replaceState(null, '', adresseUdenLinkFejl(window.location.pathname, window.location.search))
  } catch { /* adressen er kun pynt */ }
  return besked
}

function invitationBrugt() {
  try {
    const ny = adresseUdenInvitation(window.location.pathname, window.location.search)
    if (ny !== window.location.pathname + window.location.search) window.history.replaceState(null, '', ny)
  } catch { /* adressen er kun pynt */ }
}

// Supabase svarer med en bruger uden identiteter og uden fejl, når mailen
// allerede har en bekræftet konto (så mails ikke kan aflures). Mocken svarer 422.
function kontoFindesAllerede(result) {
  const rawMessage = typeof result.error?.message === 'string' ? result.error.message.toLowerCase() : ''
  if (rawMessage.includes('user already registered')) return true
  const identities = result.data?.user?.identities
  return !result.error && !result.data?.session && Array.isArray(identities) && identities.length === 0
}

const skiftKnap = {
  color: '#a8a59c', cursor: 'pointer', padding: '0.4rem 0.2rem', minHeight: '44px', boxSizing: 'border-box',
  display: 'inline-flex', alignItems: 'center', background: 'none', border: 'none', font: 'inherit',
}

export default function Auth() {
  const [start] = useState(startFraLink)
  const [email, setEmail] = useState(start.email)
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(linkFejlVedStart)
  // Ordre 4157: mailen nulstillingslinket er bedt sendt til; viser kvitteringen i stedet for formularen.
  const [sendtTil, setSendtTil] = useState(null)
  const [notice, setNotice] = useState(null)
  const [mode, setMode] = useState(start.mode) // 'login', 'signup' eller 'reset'
  const [unconfirmedEmail, setUnconfirmedEmail] = useState(null)

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setNotice(null)
    setUnconfirmedEmail(null)

    const normalizedEmail = normalizeAthleteLoginEmail(email)
    if (!normalizedEmail) {
      setError('Skriv en gyldig emailadresse')
      setLoading(false)
      return
    }
    setEmail(normalizedEmail)
    // ORDRE 406 (O3 i docs/kritik-403): uden net siger login-skærmen det, i
    // stedet for at lade atleten tro, at koden er forkert.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setError(NO_CONNECTION_MESSAGE)
      setLoading(false)
      return
    }

    if (mode === 'reset') {
      // Supabase svarer altid uden fejl her, uanset om email findes, for ikke at
      // afsløre hvilke emails der har en konto — så beskeden er neutral med vilje.
      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: window.location.origin,
      })
      if (error) setError(athleteAuthErrorMessage(error, 'reset'))
      else setSendtTil(normalizedEmail)
      setLoading(false)
      return
    }

    let result
    if (mode === 'login') {
      result = await supabase.auth.signInWithPassword({ email: normalizedEmail, password })
    } else {
      result = await supabase.auth.signUp({ email: normalizedEmail, password, options: { emailRedirectTo: window.location.origin } })
    }

    if (mode === 'signup' && kontoFindesAllerede(result)) {
      setPassword('')
      setMode('login')
      setNotice(`Der findes allerede en konto med ${normalizedEmail}. Log ind med din adgangskode, eller tryk Glemt adgangskode.`)
    } else if (result.error) {
      setError(athleteAuthErrorMessage(result.error, mode))
      const rawMessage = typeof result.error?.message === 'string' ? result.error.message.toLowerCase() : ''
      if (mode === 'login' && rawMessage.includes('email not confirmed')) setUnconfirmedEmail(normalizedEmail)
    } else if (mode === 'signup' && !result.data?.session) {
      setPassword('')
      setMode('login')
      setNotice(`Tjek din email. Vi har sendt et bekræftelseslink til ${normalizedEmail}. Når du har bekræftet, kan du logge ind her.`)
    }
    if (!result.error && result.data?.session) invitationBrugt()
    setLoading(false)
  }

  async function resendConfirmation() {
    if (!unconfirmedEmail || loading) return
    setLoading(true)
    setError(null)
    const { error } = await supabase.auth.resend({ type: 'signup', email: unconfirmedEmail, options: { emailRedirectTo: window.location.origin } })
    if (error) setError(athleteAuthErrorMessage(error, 'reset'))
    else setNotice(`Der er sendt et nyt bekræftelseslink til ${unconfirmedEmail}.`)
    setLoading(false)
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: '#141410',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: "'IBM Plex Sans', sans-serif",
    }}>
      <div style={{
        width: '100%',
        maxWidth: '380px',
        padding: '0 1.5rem',
      }}>
        <div style={{
          fontFamily: "'Playfair Display', serif",
          fontSize: '1.5rem',
          color: '#edeae2',
          marginBottom: '0.25rem',
        }}>
          Entropi<span style={{ color: '#c8923a' }}>.</span>
        </div>
        <div style={{
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: '0.58rem',
          letterSpacing: '0.12em',
          textTransform: 'uppercase',
          color: '#4a4844',
          marginBottom: '2.5rem',
        }}>
          Træning &amp; coaching
        </div>

        {mode === 'signup' && (
          <div style={{
            color: '#9b978f',
            fontSize: '0.8rem',
            lineHeight: 1.55,
            marginBottom: '1.25rem',
            padding: '0.75rem 0.85rem',
            background: 'rgba(200,146,58,0.055)',
            borderLeft: '2px solid rgba(200,146,58,0.65)',
          }}>
            Brug den samme emailadresse, som din coach har registreret. Så bliver din profil koblet sikkert ved første login.
          </div>
        )}

        {mode === 'reset' && sendtTil ? (
          <div role="status" aria-live="polite">
            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: '1.15rem', color: '#edeae2', marginBottom: '0.75rem' }}>
              Tjek din mail
            </div>
            <div style={{
              fontSize: '0.85rem', color: '#9fbd9a', lineHeight: 1.55, marginBottom: '0.75rem', padding: '0.75rem 0.85rem',
              background: 'rgba(108,186,108,0.08)', border: '1px solid rgba(108,186,108,0.22)', overflowWrap: 'anywhere',
            }}>
              Hvis {sendtTil} har en konto, er der sendt en mail med et link til at vælge en ny adgangskode.
            </div>
            <div style={{ fontSize: '0.8rem', color: '#9b978f', lineHeight: 1.55, marginBottom: '1.5rem' }}>
              Åbn linket på denne telefon. Kan du ikke finde mailen, så kig i spam, eller send linket igen om et par minutter. Linket virker kun én gang.
            </div>
            <button
              type="button"
              onClick={() => { setMode('login'); setSendtTil(null); setError(null); setNotice(null) }}
              style={{
                width: '100%', background: '#c8923a', color: '#141410', fontFamily: "'IBM Plex Mono', monospace", fontSize: '0.68rem',
                fontWeight: 500, letterSpacing: '0.1em', textTransform: 'uppercase', border: 'none', padding: '0.85rem',
                minHeight: '44px', boxSizing: 'border-box', cursor: 'pointer',
              }}
            >Tilbage til log ind</button>
            <div style={{ textAlign: 'center', marginTop: '0.75rem' }}>
              <button type="button" onClick={() => { setSendtTil(null); setError(null); setNotice(null) }} style={skiftKnap}>
                Send linket igen
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '1rem' }}>
            <label htmlFor="athlete-auth-email" style={{
              display: 'block',
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: '0.56rem',
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: '#7a7770',
              marginBottom: '0.4rem',
            }}>Email</label>
            <input
              id="athlete-auth-email"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              autoComplete="email"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                background: '#1c1c18',
                border: '1px solid rgba(237,234,226,0.13)',
                color: '#edeae2',
                fontFamily: "'IBM Plex Sans', sans-serif",
                fontSize: '0.9rem',
                fontWeight: 300,
                padding: '0.85rem 0.85rem',
                outline: 'none',
              }}
            />
          </div>

          {mode !== 'reset' && (
            <div style={{ marginBottom: '0.6rem' }}>
              <label htmlFor="athlete-auth-password" style={{
                display: 'block',
                fontFamily: "'IBM Plex Mono', monospace",
                fontSize: '0.56rem',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: '#7a7770',
                marginBottom: '0.4rem',
              }}>Adgangskode</label>
              <input
                id="athlete-auth-password"
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  background: '#1c1c18',
                  border: '1px solid rgba(237,234,226,0.13)',
                  color: '#edeae2',
                  fontFamily: "'IBM Plex Sans', sans-serif",
                  fontSize: '0.9rem',
                  fontWeight: 300,
                  padding: '0.85rem 0.85rem',
                  outline: 'none',
                }}
              />
            </div>
          )}

          {mode === 'login' && (
            <div style={{ textAlign: 'right', marginBottom: '1.5rem' }}>
              <span
                onClick={() => { setMode('reset'); setError(null); setNotice(null); setUnconfirmedEmail(null); setSendtTil(null) }}
                style={{ fontSize: '0.76rem', color: '#7a7770', cursor: 'pointer', padding: '0.4rem 0', minHeight: '44px', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center' }}
              >Glemt adgangskode?</span>
            </div>
          )}
          {mode === 'reset' && <div style={{ marginBottom: '1.5rem' }} />}

          {error && (
            <div style={{
              fontSize: '0.82rem',
              color: '#e05555',
              marginBottom: '1rem',
              padding: '0.6rem 0.85rem',
              background: 'rgba(224,85,85,0.08)',
              border: '1px solid rgba(224,85,85,0.2)',
            }}>
              {error}
            </div>
          )}

          {unconfirmedEmail && (
            <div style={{ textAlign: 'right', marginBottom: '1rem' }}>
              <span
                onClick={resendConfirmation}
                style={{ fontSize: '0.76rem', color: '#7a7770', cursor: loading ? 'default' : 'pointer', padding: '0.4rem 0', minHeight: '44px', boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', opacity: loading ? 0.6 : 1 }}
              >Send bekræftelseslink igen</span>
            </div>
          )}

          {notice && (
            <div role="status" style={{
              fontSize: '0.82rem',
              color: '#9fbd9a',
              marginBottom: '1rem',
              padding: '0.7rem 0.85rem',
              lineHeight: 1.5,
              background: 'rgba(108,186,108,0.08)',
              border: '1px solid rgba(108,186,108,0.22)',
            }}>
              {notice}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              background: '#c8923a',
              color: '#141410',
              fontFamily: "'IBM Plex Mono', monospace",
              fontSize: '0.68rem',
              fontWeight: 500,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              border: 'none',
              padding: '0.85rem',
              minHeight: '44px',
              boxSizing: 'border-box',
              cursor: loading ? 'not-allowed' : 'pointer',
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? 'Vent...' : mode === 'login' ? 'Log ind' : mode === 'reset' ? 'Send nulstillingslink' : 'Opret konto'}
          </button>
        </form>
        )}

        <div style={{
          marginTop: '1.5rem',
          textAlign: 'center',
          fontSize: '0.8rem',
          color: '#8a877f',
        }}>
          {mode === 'login' ? (
            <>Ingen konto? <button
              type="button"
              onClick={() => { setMode('signup'); setError(null); setNotice(null); setUnconfirmedEmail(null); setSendtTil(null) }}
              style={skiftKnap}
            >Opret her</button></>
          ) : (
            <>Har du en konto? <button
              type="button"
              onClick={() => { setMode('login'); setError(null); setNotice(null); setUnconfirmedEmail(null); setSendtTil(null) }}
              style={skiftKnap}
            >Log ind</button></>
          )}
        </div>
      </div>
    </div>
  )
}
